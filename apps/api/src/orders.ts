import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import { DataSource, In, IsNull, MoreThanOrEqual, Not } from 'typeorm';
import { AdminOnly, CurrentUser, LoggedIn } from './auth';
import { CartItem, Order, ORDER_STATUSES, OrderStatus, Product, User } from './entities';
import { PageQuery, skipTake, toPage } from './pagination';

const NEXT_STATUSES: Record<OrderStatus, OrderStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};

class CheckoutDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  shippingName: string;

  @IsString()
  @MinLength(6)
  @MaxLength(30)
  phone: string;

  @IsString()
  @MinLength(5)
  @MaxLength(500)
  address: string;
}

class StatusDto {
  @IsIn(ORDER_STATUSES)
  status: OrderStatus;
}

@Controller('orders')
export class OrdersController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  /** Turns the cart into an order. Everything succeeds together or not at all. */
  @Post()
  @LoggedIn()
  checkout(@CurrentUser() user: User, @Body() dto: CheckoutDto) {
    return this.db.transaction(async (tx) => {
      // Sorted by product so two checkouts lock rows in the same order.
      const rows = await tx.find(CartItem, {
        where: { userId: user.id },
        relations: { product: true },
        order: { productId: 'ASC' },
      });
      const items = rows.filter((row) => row.product);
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
          { id: item.productId, stock: MoreThanOrEqual(item.quantity), deletedAt: IsNull() },
          'stock',
          item.quantity,
        );
        if (taken.affected !== 1) {
          throw new ConflictException(`Not enough stock for ${item.product.name}`);
        }
      }

      const order = await tx.save(
        tx.create(Order, {
          ...dto,
          userId: user.id,
          totalCents: items.reduce((sum, i) => sum + i.quantity * i.product.priceCents, 0),
          items: items.map((item) => ({
            productId: item.productId,
            name: item.product.name,
            priceCents: item.product.priceCents,
            quantity: item.quantity,
          })),
        }),
      );
      return tx.findOneOrFail(Order, { where: { id: order.id }, relations: { items: true } });
    });
  }

  @Get('mine')
  @LoggedIn()
  async mine(@CurrentUser() user: User, @Query() query: PageQuery) {
    const found = await this.db.getRepository(Order).findAndCount({
      where: { userId: user.id },
      relations: { items: true },
      order: { id: 'DESC' },
      ...skipTake(query),
    });
    return toPage(found, query);
  }

  @Get()
  @AdminOnly()
  async all(@Query() query: PageQuery) {
    const found = await this.db.getRepository(Order).findAndCount({
      relations: { items: true, user: true },
      order: { id: 'DESC' },
      ...skipTake(query),
    });
    return toPage(found, query);
  }

  @Get('stats')
  @AdminOnly()
  async stats() {
    const orders = this.db.getRepository(Order);
    const revenue = await orders.sum('totalCents', { status: Not('cancelled') });
    return {
      products: await this.db.getRepository(Product).count(),
      orders: await orders.count(),
      customers: await this.db.getRepository(User).countBy({ role: 'customer' }),
      revenueCents: Number(revenue ?? 0),
    };
  }

  @Patch(':id/status')
  @AdminOnly()
  setStatus(@Param('id', ParseIntPipe) id: number, @Body() dto: StatusDto) {
    return this.db.transaction(async (tx) => {
      const order = await tx.findOne(Order, { where: { id }, relations: { items: true } });
      if (!order) throw new NotFoundException('Order not found');
      if (!NEXT_STATUSES[order.status].includes(dto.status)) {
        throw new BadRequestException(`Cannot change ${order.status} to ${dto.status}`);
      }
      // Matching on the old status stops two admins from applying a change twice.
      const changed = await tx.update(Order, { id, status: order.status }, { status: dto.status });
      if (changed.affected !== 1) throw new ConflictException('Order changed, please reload');

      if (dto.status === 'cancelled') {
        for (const item of [...order.items].sort((a, b) => a.productId - b.productId)) {
          await tx.increment(Product, { id: item.productId }, 'stock', item.quantity);
        }
      }
      return { ...order, status: dto.status };
    });
  }
}
