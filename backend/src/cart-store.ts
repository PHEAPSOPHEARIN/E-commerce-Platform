// Finding and merging carts. Used by the cart, checkout and log in.
import { EntityManager } from 'typeorm';
import { Cart, CartItem } from './entities';
import { hashToken } from './input';

/** The most of one variant a cart may hold. */
export const MAX_QUANTITY = 1000;

/** When someone logs in, what they put in the cart as a guest moves to their own cart. */
export async function mergeGuestCart(db: EntityManager, userId: string, guestToken: string) {
  const guest = await db.findOneBy(Cart, { tokenHash: hashToken(guestToken) });
  if (!guest) return;
  await db.createQueryBuilder().insert().into(Cart).values({ userId }).orIgnore().execute();
  const cart = await db.findOneByOrFail(Cart, { userId });

  for (const item of await db.find(CartItem, { where: { cartId: guest.id }, relations: { variant: true } })) {
    const same = await db.findOneBy(CartItem, { cartId: cart.id, variantId: item.variantId });
    const quantity = Math.min((same?.quantity ?? 0) + item.quantity, item.variant.stock, MAX_QUANTITY);
    if (quantity < 1) continue;
    await db.upsert(CartItem, { cartId: cart.id, variantId: item.variantId, quantity }, ['cartId', 'variantId']);
  }
  await db.delete(Cart, guest.id);
}
