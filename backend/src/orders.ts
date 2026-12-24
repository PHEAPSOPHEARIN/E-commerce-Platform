import { randomInt } from 'node:crypto';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import { IsIn, IsISO31661Alpha2, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { DataSource, EntityManager, In, IsNull, Like, Not } from 'typeorm';
import { AdminOnly, CurrentUser, LoggedIn } from './auth';
import { shippingFeeCents } from './cart';
import {
  Address,
  Cart,
  CartItem,
  Order,
  ORDER_STATUSES,
  OrderItem,
  OrderStatus,
  Payment,
  Product,
  ShippingAddress,
  User,
} from './entities';
import { Trim } from './input';
import { changeStatus, lockOrder, nextStatuses, paymentDeadline, reserveStock } from './order-status';
import { PageQuery, skipTake, toPage } from './pagination';

const CURRENCY = 'USD';
/** Statuses where the money has been received and kept. */
const SOLD: OrderStatus[] = ['paid', 'shipped', 'delivered'];

/** Letters and digits that are hard to mix up when read out on the phone. */
const orderNumber = () =>
  'ORD-' + Array.from({ length: 8 }, () => '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[randomInt(32)]).join('');

export function describe(order: Order) {
  return {
    id: order.id,
    number: order.number,
    status: order.status,
    nextStatuses: nextStatuses(order),
    currency: order.currency,
    shopName: order.shop?.shopName ?? null,
    subtotalCents: order.subtotalCents,
    shippingCents: order.shippingCents,
    totalCents: order.totalCents,
    shippingAddress: order.shippingAddress,
    needsRefund: order.needsRefund,
    expiresAt: order.expiresAt,
    createdAt: order.createdAt,
    items: [...order.items]
      .sort((a, b) => a.productName.localeCompare(b.productName) || a.variantId.localeCompare(b.variantId))
      .map((item) => ({
        id: item.id,
        variantId: item.variantId,
        name: item.productName,
        options: item.options,
        priceCents: item.unitPriceCents,
        quantity: item.quantity,
      })),
  };
}

class AddressDto {
  @Trim() @IsString() @MinLength(1) @MaxLength(100)
  recipient: string;

  @Trim() @IsString() @MinLength(6) @MaxLength(30)
  phone: string;

  @Trim() @IsString() @MinLength(3) @MaxLength(200)
  line1: string;

  @IsOptional() @Trim() @IsString() @MaxLength(200)
  line2?: string | null;

  @Trim() @IsString() @MinLength(1) @MaxLength(100)
  city: string;

  @IsOptional() @Trim() @IsString() @MaxLength(20)
  postcode?: string | null;

  /** Two letters, such as KH or TH. */
  @IsISO31661Alpha2()
  country: string;
}

class CheckoutDto {
  @IsString() @MinLength(8) @MaxLength(100) @Matches(/^[A-Za-z0-9-]+$/)
  requestKey: string;

  /** A saved address, or a new one in `address`. */
  @IsOptional() @IsUUID()
  addressId?: string;

  @IsOptional() @ValidateNested() @Type(() => AddressDto)
  address?: AddressDto;
}

export class StatusDto {
  @IsIn(ORDER_STATUSES)
  status: OrderStatus;
}

const copyOf = ({ recipient, phone, line1, line2, city, postcode, country }: Address): ShippingAddress => ({
  recipient,
  phone,
  line1,
  line2,
  city,
  postcode,
  country,
});

/** The chosen saved address, or the new one (saved unless it already is). */
async function deliveryAddress(db: EntityManager, userId: string, dto: CheckoutDto): Promise<ShippingAddress> {
  if (dto.addressId) {
    const saved = await db.findOneBy(Address, { id: dto.addressId, userId });
    if (!saved) throw new NotFoundException('Address not found');
    return copyOf(saved);
  }
  if (!dto.address) throw new BadRequestException('Enter a delivery address');
  const details = {
    ...dto.address,
    userId,
    line2: dto.address.line2 || null,
    postcode: dto.address.postcode || null,
    country: dto.address.country.toUpperCase(),
  };
  const same = (await db.findBy(Address, { userId, line1: details.line1, recipient: details.recipient })).find(
    (row) => JSON.stringify(copyOf(row)) === JSON.stringify(copyOf(details as Address)),
  );
  return copyOf(same ?? (await db.save(db.create(Address, details))));
}

/** The first order of a checkout, and the numbers of all of them. */
const placed = (orders: Order[]) => ({ ...describe(orders[0]), orderNumbers: orders.map((order) => order.number) });

/** `shopId` means a shop is asking, and may only change its own orders. */
export function setOrderStatus(db: DataSource, id: string, status: OrderStatus, shopId?: string) {
  return db.transaction(async (tx) => {
    const order = await lockOrder(tx, { id });
    if (!order || (shopId && order.shopId !== shopId)) throw new NotFoundException('Order not found');
    if (!nextStatuses(order).includes(status)) {
      throw new BadRequestException(`Cannot change ${order.status} to ${status}`);
    }
    // The customer's money may have arrived: answer the slip first.
    if (status === 'cancelled' && (await tx.existsBy(Payment, { orderId: id, status: 'submitted' }))) {
      throw new ConflictException('Approve or reject the payment slip first');
    }
    await changeStatus(tx, order, status);
    return describe(await tx.findOneOrFail(Order, { where: { id }, relations: { items: true, shop: true } }));
  });
}

@Controller('orders')
export class OrdersController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  /** Turns the cart into one order for each shop. Everything succeeds together or not at all. */
  @Post()
  @LoggedIn()
  checkout(@CurrentUser() user: User, @Body() dto: CheckoutDto) {
    return this.db.transaction(async (tx) => {
      // The lock makes a second tap on "Order" wait for the first.
      const cart = await tx.findOne(Cart, { where: { userId: user.id }, lock: { mode: 'pessimistic_write' } });

      const earlier = await tx.find(Order, {
        where: [{ requestKey: dto.requestKey }, { requestKey: Like(`${dto.requestKey}#%`) }],
        relations: { items: true, shop: true },
        order: { requestKey: 'ASC' },
      });
      if (earlier.length) {
        if (earlier.some((order) => order.userId !== user.id)) throw new ConflictException('Please try again');
        return placed(earlier);
      }

      // Sorted by variant so two checkouts lock rows in the same order.
      const rows = cart
        ? await tx.find(CartItem, {
            where: { cartId: cart.id },
            relations: { variant: { product: true } },
            order: { variantId: 'ASC' },
          })
        : [];
      const items = rows.filter((row) => row.variant.product.status === 'active');
      if (!items.length) throw new BadRequestException('Your cart is empty');

      await reserveStock(
        tx,
        items.map((item) => ({ variantId: item.variantId, quantity: item.quantity, name: item.variant.product.name })),
      );

      const shippingAddress = await deliveryAddress(tx, user.id, dto);
      const byShop = new Map<string | null, typeof items>();
      for (const item of items) {
        const { shopId } = item.variant.product;
        byShop.set(shopId, [...(byShop.get(shopId) ?? []), item]);
      }

      const ids: string[] = [];
      for (const [shopId, own] of byShop) {
        const subtotalCents = own.reduce((sum, item) => sum + item.quantity * item.variant.priceCents, 0);
        const shippingCents = shippingFeeCents();
        const { id } = await tx.save(
          tx.create(Order, {
            number: orderNumber(),
            userId: user.id,
            shopId,
            // Unique for each order, and still found by the checkout's own key.
            requestKey: ids.length ? `${dto.requestKey}#${ids.length}` : dto.requestKey,
            currency: CURRENCY,
            subtotalCents,
            shippingCents,
            totalCents: subtotalCents + shippingCents,
            shippingAddress,
            expiresAt: paymentDeadline(),
          }),
        );
        await tx.insert(
          OrderItem,
          own.map((item) => ({
            orderId: id,
            variantId: item.variantId,
            productName: item.variant.product.name,
            options: item.variant.options,
            unitPriceCents: item.variant.priceCents,
            quantity: item.quantity,
          })),
        );
        ids.push(id);
      }
      await tx.delete(CartItem, { cartId: cart!.id });
      return placed(
        await tx.find(Order, { where: { id: In(ids) }, relations: { items: true, shop: true }, order: { requestKey: 'ASC' } }),
      );
    });
  }

  @Get('mine')
  @LoggedIn()
  async mine(@CurrentUser() user: User, @Query() query: PageQuery) {
    const [orders, total] = await this.db.getRepository(Order).findAndCount({
      where: { userId: user.id },
      relations: { items: true, shop: true },
      order: { createdAt: 'DESC' },
      ...skipTake(query),
    });
    return toPage([orders.map(describe), total], query);
  }

  @Get()
  @AdminOnly()
  async all(@Query() query: PageQuery) {
    const [orders, total] = await this.db.getRepository(Order).findAndCount({
      relations: { items: true, user: true, shop: true },
      order: { createdAt: 'DESC' },
      ...skipTake(query),
    });
    return toPage([orders.map((order) => ({ ...describe(order), user: order.user })), total], query);
  }

  @Get('stats')
  @AdminOnly()
  async stats() {
    const orders = this.db.getRepository(Order);
    return {
      products: await this.db.getRepository(Product).countBy({ status: 'active' }),
      orders: await orders.count(),
      customers: await this.db.getRepository(User).countBy({ role: In(['customer', 'shop']) }),
      // Money for a shop's order goes to the shop, so it is counted apart.
      revenueCents: Number((await orders.sum('totalCents', { status: In(SOLD), shopId: IsNull() })) ?? 0),
      shopSalesCents: Number((await orders.sum('totalCents', { status: In(SOLD), shopId: Not(IsNull()) })) ?? 0),
    };
  }

  /** Units and money per product and per month, from paid orders. Monthly money leaves out shops' sales. */
  @Get('product-sales')
  @AdminOnly()
  async productSales() {
    const orders = await this.db.getRepository(Order).find({
      where: { status: In(SOLD) },
      relations: { items: { variant: true } },
    });
    const products = new Map<string, { productId: string; units: number; revenueCents: number }>();
    const months = new Map<string, { month: string; units: number; revenueCents: number }>();
    for (const order of orders) {
      const month = order.createdAt.toISOString().slice(0, 7);
      const monthly = months.get(month) ?? { month, units: 0, revenueCents: 0 };
      months.set(month, monthly);
      for (const { variant, quantity, unitPriceCents } of order.items) {
        const product = products.get(variant.productId) ?? { productId: variant.productId, units: 0, revenueCents: 0 };
        products.set(variant.productId, product);
        for (const total of [product, monthly]) total.units += quantity;
        product.revenueCents += quantity * unitPriceCents;
        if (!order.shopId) monthly.revenueCents += quantity * unitPriceCents;
      }
    }
    return {
      products: [...products.values()],
      months: [...months.values()].sort((a, b) => a.month.localeCompare(b.month)),
    };
  }

  @Patch(':id/status')
  @AdminOnly()
  setStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: StatusDto) {
    return setOrderStatus(this.db, id, dto.status);
  }
}

@Controller('addresses')
@LoggedIn()
export class AddressesController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  /** The customer's saved addresses, newest first. */
  @Get()
  list(@CurrentUser() user: User) {
    return this.db.manager.find(Address, { where: { userId: user.id }, order: { createdAt: 'DESC' } });
  }
}
