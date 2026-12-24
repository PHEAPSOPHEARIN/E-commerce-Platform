// What the apps see of a product, including the price after any running promotion.
import { existsSync } from 'node:fs';
import { join, normalize, sep } from 'node:path';
import { EntityManager } from 'typeorm';
import { Category, Product, Promotion } from './entities';

/** Relations a product needs before it can be passed to `publicProducts`. */
export const PRODUCT_RELATIONS = { category: true, brand: true, images: true } as const;

export const PUBLIC_DIR = join(__dirname, '..', 'public');

/**
 * The primary image as a full web address. A path such as /img/buds.jpg only
 * counts if the file is really in `backend/public`, so apps never show a broken image.
 */
export function imageUrl(product: Product): string | null {
  const url = product.images?.find((image) => image.isPrimary)?.url;
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  const file = normalize(join(PUBLIC_DIR, url));
  if (!file.startsWith(PUBLIC_DIR + sep) || !existsSync(file)) return null;
  const host = process.env.PUBLIC_URL || `http://localhost:${process.env.PORT ?? 4000}`;
  return host.replace(/\/$/, '') + url;
}

const running = (promo: Promotion, now: Date) =>
  promo.type === 'percentage' &&
  (!promo.startsAt || promo.startsAt <= now) &&
  (!promo.endsAt || promo.endsAt >= now);

/** A category and all the ones above it. */
function lineage(categories: Map<number, Category>, id: number) {
  const ids = new Set<number>();
  for (let next: number | null = id; next && !ids.has(next); next = categories.get(next)?.parentId ?? null) {
    ids.add(next);
  }
  return ids;
}

/**
 * Adds `salePriceCents`. If several promotions match, the highest priority wins,
 * then the biggest discount. Discounts do not stack.
 */
export async function publicProducts(db: EntityManager, products: Product[]) {
  const now = new Date();
  const [active, categoryRows] = await Promise.all([
    db.find(Promotion, { where: { isActive: true }, relations: { products: true } }),
    db.find(Category),
  ]);
  const promos = active
    .filter((promo) => running(promo, now))
    .sort((a, b) => b.priority - a.priority || b.discountValue - a.discountValue);
  const categories = new Map(categoryRows.map((category) => [category.id, category]));

  return products.map((product) => {
    const parents = lineage(categories, product.categoryId);
    const promo = promos.find(
      (p) =>
        (!p.vendorId || p.vendorId === product.vendorId) &&
        (p.appliesTo === 'specific_products'
          ? p.products.some((row) => row.productId === product.id)
          : (!p.categoryId || parents.has(p.categoryId)) && (!p.brandId || p.brandId === product.brandId)),
    );
    const sale = promo
      ? Math.max(1, Math.round((product.priceCents * (100 - promo.discountValue)) / 100))
      : null;

    // Listed one by one so private columns such as cost price are never sent.
    return {
      id: product.id,
      name: product.name,
      description: product.description,
      category: product.category.name,
      brand: product.brand?.name ?? null,
      priceCents: product.priceCents,
      salePriceCents: sale,
      stock: product.stockQty,
      imageUrl: imageUrl(product),
      createdAt: product.createdAt,
    };
  });
}

export const unitPrice = (product: { priceCents: number; salePriceCents: number | null }) =>
  product.salePriceCents ?? product.priceCents;
