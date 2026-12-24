// Payment messages sent by a payment provider.
import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  RawBodyRequest,
  Req,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { IsIn, IsInt, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { Order, Payment, PaymentStatus, WebhookEvent } from './entities';
import { changeStatus, lockOrder } from './order-status';

class PaymentEventDto {
  @IsString() @MinLength(1) @MaxLength(200)
  eventId: string;

  @IsString() @MinLength(1) @MaxLength(50)
  orderNumber: string;

  /** The provider's id for this payment. */
  @IsString() @MinLength(1) @MaxLength(200)
  providerRef: string;

  @IsIn(['pending', 'succeeded', 'failed', 'refunded'])
  status: PaymentStatus;

  /** In cents. */
  @IsInt() @Min(1) @Max(2_000_000_000)
  amount: number;
}

/** A message can arrive late, so a payment never goes back to an earlier state. */
const RANK: Record<PaymentStatus, number> = { pending: 0, submitted: 0, failed: 1, succeeded: 2, refunded: 3 };

/**
 * POST /api/webhooks/payments/:provider, signed with PAYMENT_WEBHOOK_SECRET:
 * the X-Signature header is the hex HMAC-SHA256 of the request body.
 */
@Controller('webhooks/payments')
export class PaymentsController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  @Post(':provider')
  @HttpCode(200)
  async receive(
    @Req() request: RawBodyRequest<unknown>,
    @Param('provider') provider: string,
    @Body() event: PaymentEventDto,
    @Headers('x-signature') signature = '',
  ) {
    const secret = process.env.PAYMENT_WEBHOOK_SECRET;
    if (!secret || secret.length < 32) throw new ServiceUnavailableException('Payments are not set up');
    const expected = createHmac('sha256', secret).update(request.rawBody ?? '').digest();
    const given = Buffer.from(signature, 'hex');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      throw new UnauthorizedException('Wrong signature');
    }
    // Bank transfers are approved by an admin, never by a message.
    if (!/^[a-z0-9_-]{1,50}$/.test(provider) || provider === 'manual' || provider === 'bank_transfer') {
      throw new BadRequestException('Unknown provider');
    }

    return this.db.transaction(async (tx) => {
      const first = await tx
        .createQueryBuilder()
        .insert()
        .into(WebhookEvent)
        .values({ provider, eventId: event.eventId })
        .orIgnore()
        .returning('id')
        .execute();
      if (!first.raw.length) return { duplicate: true };

      // Throwing undoes the event row too, so the provider may send it again.
      const order = await lockOrder(tx, { number: event.orderNumber });
      if (!order) throw new NotFoundException('Order not found');

      const payment = await tx.findOneBy(Payment, { provider, providerRef: event.providerRef });
      if (payment && payment.orderId !== order.id) throw new BadRequestException('Payment belongs to another order');
      if (payment && RANK[event.status] <= RANK[payment.status]) return { ignored: true };
      const values = { status: event.status, amountCents: event.amount };
      if (payment) await tx.update(Payment, payment.id, values);
      else await tx.insert(Payment, { orderId: order.id, provider, providerRef: event.providerRef, ...values });

      await this.apply(tx, order, event);
      return { received: true };
    });
  }

  private async apply(tx: Parameters<typeof changeStatus>[0], order: Order, event: PaymentEventDto) {
    if (event.status === 'succeeded') {
      if (order.status === 'pending_payment' && event.amount === order.totalCents) {
        await changeStatus(tx, order, 'paid');
      } else {
        // Money for a cancelled order, a second payment or a wrong amount.
        await tx.update(Order, order.id, { needsRefund: true });
      }
    }
    if (event.status === 'refunded') {
      const stillPaid = await tx.existsBy(Payment, { orderId: order.id, status: 'succeeded' });
      if (stillPaid) return;
      if (order.status === 'pending_payment' || order.status === 'cancelled') {
        await tx.update(Order, order.id, { needsRefund: false });
      } else if (order.status !== 'refunded') {
        await changeStatus(tx, order, 'refunded');
      }
    }
  }
}
