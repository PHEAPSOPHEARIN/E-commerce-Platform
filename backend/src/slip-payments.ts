// Payment by bank transfer. The customer transfers the money and uploads a photo
// of the slip. An admin checks the bank account, then approves or rejects it.
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { unlink } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { InjectDataSource } from '@nestjs/typeorm';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { DataSource, EntityManager, IsNull, LessThan } from 'typeorm';
import { AdminOnly, CurrentUser, LoggedIn } from './auth';
import { Order, Payment, PaymentStatus, User } from './entities';
import { IMAGES, publicHost, qrUrl, saveImage } from './images';
import { isDuplicate } from './input';
import { changeStatus, isLate, lockOrder, paymentDeadline } from './order-status';
import { describe } from './orders';
import { PageQuery, skipTake, toPage } from './pagination';
import { imageSrc } from './products';

const BANK = 'bank_transfer';
const MAX_SLIP_BYTES = 5 * 1024 * 1024;
const LINK_MINUTES = 10;
const EVERY_FIVE_MINUTES = 5 * 60_000;

const problem = (status: number, code: string, message: string) =>
  new HttpException({ statusCode: status, code, message }, status);
const orderNotFound = () => problem(404, 'order_not_found', 'Order not found');
const notPayable = () => problem(409, 'order_not_payable', 'This order can no longer be paid');

// ---------- The rules ----------

/** A new slip for an order. Returns the id of the payment. */
export function submitSlip(db: DataSource, { orderId, userId, slipKey }: { orderId: string; userId: string; slipKey: string }) {
  return db.transaction(async (tx) => {
    const order = await lockOrder(tx, { id: orderId });
    if (!order || order.userId !== userId) throw orderNotFound();
    if (order.status !== 'pending_payment' || isLate(order)) throw notPayable();
    if (await tx.existsBy(Payment, { orderId, status: 'submitted' })) {
      throw problem(409, 'slip_already_waiting', 'Your slip is already being checked');
    }
    const { identifiers } = await tx.insert(Payment, {
      orderId,
      provider: BANK,
      status: 'submitted',
      amountCents: order.totalCents,
      slipKey,
      submittedAt: new Date(),
    });
    return identifiers[0].id as string;
  });
}

/**
 * The waiting slip and its order, with the order locked. `shopId` is whose
 * money it is: only that shop (or, for null, the admin) can see the bank account.
 */
async function lockSlip(tx: EntityManager, paymentId: string, shopId: string | null) {
  const found = await tx.findOneBy(Payment, { id: paymentId, provider: BANK });
  if (!found) throw problem(404, 'payment_not_found', 'Payment not found');
  const order = (await lockOrder(tx, { id: found.orderId }))!;
  if (order.shopId !== shopId) throw problem(404, 'payment_not_found', 'Payment not found');
  // Read again: another admin may have answered while we waited for the lock.
  const payment = await tx.findOneByOrFail(Payment, { id: paymentId });
  if (payment.status !== 'submitted') throw problem(409, 'payment_not_waiting', 'This slip was already checked');
  return { order, payment };
}

/** The money is in the bank account: the order is paid. */
export async function approveSlip(
  db: DataSource,
  { paymentId, adminId, bankReference, shopId = null }: { paymentId: string; adminId: string; bankReference: string; shopId?: string | null },
) {
  // "ab 123" and "AB123" are the same transfer.
  const providerRef = bankReference.replace(/\s+/g, '').toUpperCase();
  if (!providerRef) throw problem(400, 'reference_required', 'Enter the bank reference number');
  try {
    await db.transaction(async (tx) => {
      const { order, payment } = await lockSlip(tx, paymentId, shopId);
      if (order.status !== 'pending_payment') throw notPayable();
      await tx.update(Payment, payment.id, { status: 'succeeded', providerRef, reviewedBy: adminId, reviewedAt: new Date() });
      await changeStatus(tx, order, 'paid');
    });
  } catch (error) {
    // The unique (provider, provider_ref) rule: one transfer pays one order.
    if (isDuplicate(error)) throw problem(409, 'reference_already_used', 'This transfer already paid another order');
    throw error;
  }
}

/** The money is missing or wrong: the customer gets 24 more hours. */
export async function rejectSlip(
  db: DataSource,
  { paymentId, adminId, reason, shopId = null }: { paymentId: string; adminId: string; reason: string; shopId?: string | null },
) {
  const rejectReason = reason.trim();
  if (!rejectReason) throw problem(400, 'reason_required', 'Enter the reason');
  await db.transaction(async (tx) => {
    const { order, payment } = await lockSlip(tx, paymentId, shopId);
    await tx.update(Payment, payment.id, { status: 'failed', rejectReason, reviewedBy: adminId, reviewedAt: new Date() });
    if (order.status === 'pending_payment') await tx.update(Order, order.id, { expiresAt: paymentDeadline() });
  });
}

/** Cancels unpaid orders whose time is over and puts the stock back. Returns how many. */
export async function cancelExpiredOrders(db: DataSource) {
  const late = await db.manager.find(Order, {
    where: { status: 'pending_payment', expiresAt: LessThan(new Date()) },
    select: { id: true },
  });
  let cancelled = 0;
  for (const { id } of late) {
    await db.transaction(async (tx) => {
      const order = await lockOrder(tx, { id });
      if (!order || order.status !== 'pending_payment' || !isLate(order)) return;
      // An order with a slip waiting is never cancelled.
      if (await tx.existsBy(Payment, { orderId: id, status: 'submitted' })) return;
      await changeStatus(tx, order, 'cancelled');
      cancelled++;
    });
  }
  return cancelled;
}

@Injectable()
export class ExpiredOrdersJob implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;

  constructor(@InjectDataSource() private readonly db: DataSource) {}

  onModuleInit() {
    const run = () =>
      cancelExpiredOrders(this.db).catch((error) => console.error('Could not cancel late orders:', error.message));
    run();
    this.timer = setInterval(run, EVERY_FIVE_MINUTES);
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }
}

// ---------- Slip photos ----------

/** Outside `public`, so a slip is only reachable through a signed link. */
const slipDirectory = () => resolve(process.env.SLIP_DIR || join(__dirname, '..', 'private', 'slips'));

// New on each start, so old links stop working after a restart.
const LINK_SECRET = randomBytes(32);
const sign = (paymentId: string, expires: string) =>
  createHmac('sha256', LINK_SECRET).update(`${paymentId}.${expires}`).digest();

/** An address that shows one slip for a few minutes. */
export function slipLink(paymentId: string) {
  const expires = String(Date.now() + LINK_MINUTES * 60_000);
  return `${publicHost()}/api/slips/${paymentId}?expires=${expires}&signature=${sign(paymentId, expires).toString('hex')}`;
}

/** The shop's account, from .env. Null until all three are filled in. */
function bankDetails() {
  const { BANK_NAME: name, BANK_ACCOUNT_NAME: accountName, BANK_ACCOUNT_NUMBER: accountNumber } = process.env;
  return name && accountName && accountNumber ? { name, accountName, accountNumber } : null;
}

// ---------- Routes ----------

@Controller('slips')
export class SlipsController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  /** No login: the signature in the link is the permission. */
  @Get(':id')
  async show(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('expires') expires = '',
    @Query('signature') signature = '',
    @Res({ passthrough: true }) response: { set: (headers: Record<string, string>) => void },
  ) {
    const given = Buffer.from(String(signature), 'hex');
    const expected = sign(id, String(expires));
    if (given.length !== expected.length || !timingSafeEqual(given, expected) || !(Number(expires) > Date.now())) {
      throw problem(403, 'link_expired', 'This link has expired');
    }
    const payment = await this.db.manager.findOneBy(Payment, { id });
    const file = payment?.slipKey ? join(slipDirectory(), payment.slipKey) : null;
    if (!file || !existsSync(file)) throw problem(404, 'payment_not_found', 'Slip not found');
    response.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    return new StreamableFile(createReadStream(file), { type: IMAGES.find((kind) => kind.ext === extname(file))!.type });
  }
}

@Controller('orders')
export class OrderPaymentController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  /** One of your own orders, with what is needed to pay it. */
  @Get(':number')
  @LoggedIn()
  async view(@CurrentUser() user: User, @Param('number') number: string) {
    const order = await this.own(user, number);
    const slip = await this.db.manager.findOne(Payment, {
      where: { orderId: order.id, provider: BANK },
      order: { submittedAt: 'DESC' },
    });
    return {
      ...describe(order),
      // A shop is paid to its own QR code; the website's own orders to its account.
      bank: order.shop ? null : bankDetails(),
      qrUrl: order.shop ? qrUrl(order.shop.qrKey) : process.env.BANK_QR ? imageSrc(process.env.BANK_QR) : null,
      slip: slip && {
        status: slip.status,
        submittedAt: slip.submittedAt,
        rejectReason: slip.rejectReason,
        url: slipLink(slip.id),
      },
    };
  }

  /** The photo goes in the form field `slip`. */
  @Post(':number/slip')
  @LoggedIn()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('slip', { limits: { fileSize: MAX_SLIP_BYTES, files: 1, fields: 0 } }))
  async upload(@CurrentUser() user: User, @Param('number') number: string, @UploadedFile() file?: { buffer: Buffer }) {
    const order = await this.own(user, number);
    if (!file) throw problem(400, 'invalid_slip', 'Send a JPG, PNG or WebP photo');
    const slipKey = await saveImage(slipDirectory(), file.buffer, 'invalid_slip');
    try {
      await submitSlip(this.db, { orderId: order.id, userId: user.id, slipKey });
    } catch (error) {
      await unlink(join(slipDirectory(), slipKey));
      throw error;
    }
    return this.view(user, number);
  }

  private async own(user: User, number: string) {
    const order = await this.db.manager.findOne(Order, { where: { number, userId: user.id }, relations: { items: true, shop: true } });
    if (!order) throw orderNotFound();
    return order;
  }
}

class PaymentQuery extends PageQuery {
  @IsOptional() @IsIn(['submitted', 'succeeded', 'failed', 'refunded'])
  status?: PaymentStatus;
}

// Both are optional here so that an empty one gets its own error code.
class ApproveDto {
  @IsOptional() @IsString() @MaxLength(100)
  bankReference?: string;
}

class RejectDto {
  @IsOptional() @IsString() @MaxLength(500)
  reason?: string;
}

@Controller('admin/payments')
@AdminOnly()
export class AdminPaymentsController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  /** Slips for the website's own orders (shops check their own), oldest first. */
  @Get()
  async list(@Query() query: PaymentQuery) {
    const [payments, total] = await this.db.manager.findAndCount(Payment, {
      where: { provider: BANK, status: query.status ?? 'submitted', order: { shopId: IsNull() } },
      relations: { order: { user: true } },
      order: { submittedAt: 'ASC' },
      ...skipTake(query),
    });
    const items = payments.map(({ id, status, amountCents, submittedAt, rejectReason, providerRef, order }) => ({
      id,
      status,
      amountCents,
      submittedAt,
      rejectReason,
      bankReference: providerRef,
      slipUrl: slipLink(id),
      order: {
        number: order.number,
        status: order.status,
        totalCents: order.totalCents,
        customer: order.user.name,
        phone: order.shippingAddress.phone,
      },
    }));
    return toPage([items, total], query);
  }

  @Post(':id/approve')
  @HttpCode(204)
  async approve(@CurrentUser() admin: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ApproveDto) {
    await approveSlip(this.db, { paymentId: id, adminId: admin.id, bankReference: dto.bankReference ?? '' });
  }

  @Post(':id/reject')
  @HttpCode(204)
  async reject(@CurrentUser() admin: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RejectDto) {
    await rejectSlip(this.db, { paymentId: id, adminId: admin.id, reason: dto.reason ?? '' });
  }
}
