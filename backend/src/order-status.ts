// The rules for moving an order from one status to the next.
import { ConflictException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Order, OrderItem, OrderStatus, Payment, ProductVariant } from './entities';

export function nextStatuses(order: { status: OrderStatus; needsRefund: boolean }): OrderStatus[] {
  switch (order.status) {
    // Becomes "paid" only when a slip is approved or a payment provider says so.
    case 'pending_payment':
      return ['cancelled'];
    case 'paid':
      return ['shipped', 'cancelled', 'refunded'];
    case 'shipped':
      return ['delivered', 'refunded'];
    case 'delivered':
      return ['refunded'];
    case 'cancelled':
      return order.needsRefund ? ['refunded'] : [];
    default:
      return [];
  }
}

/** How long a customer has to pay. */
export const paymentDeadline = (from = new Date()) => new Date(from.getTime() + 24 * 60 * 60_000);

export const isLate = ({ expiresAt }: { expiresAt: Date | null }) => !!expiresAt && expiresAt <= new Date();

/**
 * Takes the stock for a new order. Throwing undoes the whole transaction.
 * Items must be sorted by variant so two checkouts lock rows in the same order.
 */
export async function reserveStock(db: EntityManager, items: { variantId: string; quantity: number; name: string }[]) {
  for (const { variantId, quantity, name } of items) {
    const taken = await db
      .createQueryBuilder()
      .update(ProductVariant)
      .set({ stock: () => `stock - ${Number(quantity)}` })
      .where('id = :variantId AND stock >= :quantity', { variantId, quantity })
      .execute();
    if (taken.affected !== 1) throw new ConflictException(`Not enough stock for ${name}`);
  }
}

/** Reads an order and keeps others from changing it until the transaction ends. */
export const lockOrder = (db: EntityManager, where: { id: string } | { number: string }) =>
  db.findOne(Order, { where, lock: { mode: 'pessimistic_write' } });

/** `order` must come from `lockOrder`. */
export async function changeStatus(db: EntityManager, order: Order, to: OrderStatus) {
  const from = order.status;
  // Goods go back on the shelf only if they never left.
  if (to === 'cancelled' || (to === 'refunded' && from === 'paid')) {
    const items = await db.find(OrderItem, { where: { orderId: order.id }, order: { variantId: 'ASC' } });
    for (const item of items) {
      await db.increment(ProductVariant, { id: item.variantId }, 'stock', item.quantity);
    }
  }
  if (to === 'refunded') {
    await db.update(Payment, { orderId: order.id, status: 'succeeded' }, { status: 'refunded' });
  }
  const needsRefund = to === 'refunded' ? false : to === 'cancelled' ? from === 'paid' || order.needsRefund : order.needsRefund;
  await db.update(Order, order.id, { status: to, needsRefund });
  Object.assign(order, { status: to, needsRefund });
}
