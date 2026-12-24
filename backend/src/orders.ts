import { randomInt } from 'node:crypto';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import { DataSource, EntityManager, In, IsNull, MoreThanOrEqual, Not } from 'typeorm';
import { describeUsers, Principal } from './access';
import { Can, CurrentUser, LoggedIn } from './auth';
import {
  CartItem,
  Order,
  ORDER_STATUSES,
  OrderItem,
  OrderStatus,
  Payment,
  Product,
  ProductVariant,
  RoleUser,
  User,
  UserAddress,
} from './entities';
import { IdPipe, Trim } from './input';
import { PageQuery, skipTake, toPage } from './pagination';
import { PRODUCT_RELATIONS, publicProducts, unitPrice } from './pricing';

const NEXT_STATUSES: Record<OrderStatus, OrderStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};

const RELATIONS = { items: true, address: true } as const;

/** Letters and digits that are hard to mix up when read out on the phone. */
const orderNumber = () =>
  'ORD-' + Array.from({ length: 6 }, () => '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[randomInt(32)]).join('');

function describe(order: Order) {
  const { address } = order;
  return {
    id: order.id,
    orderNo: order.orderNo,
    status: order.status,
    paymentStatus: order.paymentStatus,
    subtotalCents: order.subtotalCents,
    discountCents: order.discountCents,
    shippingFeeCents: order.shippingFeeCents,
    taxCents: order.taxCents,
    totalCents: order.totalCents,
    shippingName: address.recipient,
    phone: address.phone ?? '',
    address: [address.street, address.city, address.country].filter(Boolean).join(', '),
    createdAt: order.createdAt,
    items: [...order.items]
      .sort((a, b) => a.id - b.id)
      .map((item) => ({
        id: item.id,
        productId: item.productId,
        name: item.variantName ? `${item.productName} (${item.variantName})` : item.productName,
        priceCents: item.unitPriceCents,
        quantity: item.quantity,
      })),
  };
}

class CheckoutDto {
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  shippingName: string;

  @Trim()
  @IsString()
  @MinLength(6)
  @MaxLength(30)
  phone: string;

  @Trim()
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  address: string;
}

class StatusDto {
  @IsIn(ORDER_STATUSES)
  status: OrderStatus;
}

/** Orders never change an address, so a repeat delivery can reuse the row. */
async function deliveryAddress(db: EntityManager, userId: number, dto: CheckoutDto) {
  const details = { userId, recipient: dto.shippingName, phone: dto.phone, street: dto.address };
  return (
    (await db.findOneBy(UserAddress, { ...details, city: IsNull(), country: IsNull() })) ??
    (await db.save(db.create(UserAddress, { ...details, label: 'Delivery' })))
  );
}

@Controller('orders')
export class OrdersController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  /** Turns the cart into an order. Everything succeeds together or not at all. */
  @Post()
  @LoggedIn()
  checkout(@CurrentUser() user: Principal, @Body() dto: CheckoutDto) {
    return this.db.transaction(async (tx) => {
      // Sorted by product so two checkouts lock rows in the same order.
      const rows = await tx.find(CartItem, {
        where: { userId: user.id },
        relations: { product: PRODUCT_RELATIONS },
        order: { productId: 'ASC' },
      });
      const items = rows.filter((row) => row.product?.status === 'active');
      if (!items.length) throw new BadRequestException('Your cart is empty');

      // Claim the cart first: a double-tap on "Order" must not create two orders.
      const claimed = await tx.delete(CartItem, {
        userId: user.id,
        productId: In(items.map((item) => item.productId)),
      });
      if (claimed.affected !== items.length) {
        throw new ConflictException('Your cart changed, please try again');
      }

      for (const item of items) {
        const taken = await tx.decrement(
          Product,
          { id: item.productId, stockQty: MoreThanOrEqual(item.quantity), deletedAt: IsNull() },
          'stockQty',
          item.quantity,
        );
        if (taken.affected !== 1) {
          throw new ConflictException(`Not enough stock for ${item.product.name}`);
        }
      }

      const priced = await publicProducts(tx, items.map((item) => item.product));
      const lines = items.map((item, i) => ({
        productId: item.productId,
        vendorId: item.product.vendorId,
        productName: item.product.name,
        unitPriceCents: unitPrice(priced[i]),
        quantity: item.quantity,
        subtotalCents: unitPrice(priced[i]) * item.quantity,
      }));
      const subtotalCents = lines.reduce((sum, line) => sum + line.subtotalCents, 0);
      const shippingFeeCents = Math.round(Number(process.env.SHIPPING_FEE || 0) * 100);
      const taxCents = Math.round((subtotalCents * Number(process.env.TAX_PERCENT || 0)) / 100);

      const { id } = await tx.save(
        tx.create(Order, {
          userId: user.id,
          addressId: (await deliveryAddress(tx, user.id, dto)).id,
          orderNo: orderNumber(),
          subtotalCents,
          discountCents: 0,
          shippingFeeCents,
          taxCents,
          totalCents: subtotalCents + shippingFeeCents + taxCents,
          items: lines.map((line) => tx.create(OrderItem, line)),
        }),
      );
      const order = await tx.findOneOrFail(Order, { where: { id }, relations: RELATIONS });
      await tx.insert(Payment, { orderId: id, method: 'cash_on_delivery', amountCents: order.totalCents });
      return describe(order);
    });
  }

  @Get('mine')
  @LoggedIn()
  async mine(@CurrentUser() user: Principal, @Query() query: PageQuery) {
    const [orders, total] = await this.db.getRepository(Order).findAndCount({
      where: { userId: user.id },
      relations: RELATIONS,
      order: { id: 'DESC' },
      ...skipTake(query),
    });
    return toPage([orders.map(describe), total], query);
  }

  @Get()
  @Can('orders.view_all')
  async all(@Query() query: PageQuery) {
    const [orders, total] = await this.db.getRepository(Order).findAndCount({
      relations: { ...RELATIONS, user: true },
      order: { id: 'DESC' },
      ...skipTake(query),
    });
    const users = await describeUsers(this.db.manager, orders.map((order) => order.user));
    return toPage([orders.map((order, i) => ({ ...describe(order), user: users[i].public })), total], query);
  }

  @Get('stats')
  @Can('orders.view_all')
  async stats() {
    const orders = this.db.getRepository(Order);
    // sum() returns the database value (dollars), not cents.
    const revenue = await orders.sum('totalCents', { status: Not('cancelled') });
    return {
      products: await this.db.getRepository(Product).count(),
      orders: await orders.count(),
      customers: await this.db.getRepository(RoleUser).countBy({ role: { name: 'customer' } }),
      revenueCents: Math.round(Number(revenue ?? 0) * 100),
    };
  }

  /** Units and money per product and per month. Cancelled orders do not count. */
  @Get('product-sales')
  @Can('orders.view_all')
  async productSales() {
    const orders = await this.db.getRepository(Order).find({
      where: { status: Not('cancelled') },
      relations: { items: true },
    });
    const products = new Map<number, { productId: number; units: number; revenueCents: number }>();
    const months = new Map<string, { month: string; units: number; revenueCents: number }>();
    for (const order of orders) {
      const month = order.createdAt.toISOString().slice(0, 7);
      const monthly = months.get(month) ?? { month, units: 0, revenueCents: 0 };
      months.set(month, monthly);
      for (const { productId, quantity, subtotalCents } of order.items) {
        const product = products.get(productId) ?? { productId, units: 0, revenueCents: 0 };
        products.set(productId, product);
        for (const total of [product, monthly]) {
          total.units += quantity;
          total.revenueCents += subtotalCents;
        }
      }
    }
    return {
      products: [...products.values()],
      months: [...months.values()].sort((a, b) => a.month.localeCompare(b.month)),
    };
  }

  @Patch(':id/status')
  @Can('orders.update_status')
  setStatus(@Param('id', IdPipe) id: number, @Body() dto: StatusDto) {
    return this.db.transaction(async (tx) => {
      const order = await tx.findOne(Order, { where: { id }, relations: RELATIONS });
      if (!order) throw new NotFoundException('Order not found');
      if (!NEXT_STATUSES[order.status].includes(dto.status)) {
        throw new BadRequestException(`Cannot change ${order.status} to ${dto.status}`);
      }
      // Matching on the old status stops two admins from applying a change twice.
      const changed = await tx.update(Order, { id, status: order.status }, { status: dto.status });
      if (changed.affected !== 1) throw new ConflictException('Order changed, please reload');

      const cod = { orderId: id, method: 'cash_on_delivery', status: 'pending' };
      if (dto.status === 'cancelled') {
        for (const item of [...order.items].sort((a, b) => a.productId - b.productId)) {
          await tx.increment(Product, { id: item.productId }, 'stockQty', item.quantity);
          if (item.variantId) {
            await tx.increment(ProductVariant, { id: item.variantId }, 'stockQty', item.quantity);
          }
        }
        await tx.update(Payment, cod, { status: 'cancelled' });
      }
      // Cash is collected when the parcel arrives.
      if (dto.status === 'delivered') {
        const paid = await tx.update(Payment, cod, { status: 'succeeded', paidAt: new Date() });
        if (paid.affected) {
          await tx.update(Order, id, { paymentStatus: 'paid' });
          order.paymentStatus = 'paid';
        }
      }
      return describe({ ...order, status: dto.status });
    });
  }
}
