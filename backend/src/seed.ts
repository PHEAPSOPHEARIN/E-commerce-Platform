// A few sample categories and products for an empty shop.
import { DataSource } from 'typeorm';
import { Category, Product, ProductImage, ProductVariant } from './entities';
import { uniqueSlug } from './input';

type Variant = [sku: string, options: Record<string, string>, dollars: number, stock: number];
const PRODUCTS: { category: string; name: string; description: string; image: string; variants: Variant[] }[] = [
  {
    category: 'Smartphones',
    name: 'Galaxy S25',
    description: 'Samsung Galaxy S25 smartphone.',
    image: '/img/s25.jpg',
    variants: [
      ['S25-BLK-128', { color: 'Phantom Black', storage: '128 GB' }, 999, 20],
      ['S25-BLU-256', { color: 'Icy Blue', storage: '256 GB' }, 1099, 30],
    ],
  },
  {
    category: 'Accessories',
    name: 'Galaxy Buds',
    description: 'Samsung Galaxy Buds wireless earbuds.',
    image: '/img/buds.jpg',
    variants: [['BUDS-WHT', {}, 149, 120]],
  },
  {
    category: 'Clothing',
    name: 'Cotton T-Shirt',
    description: 'Soft everyday T-shirt.',
    image: '/img/tshirt.jpg',
    variants: [
      ['TEE-WHT-M', { size: 'M', color: 'White' }, 8, 50],
      ['TEE-WHT-L', { size: 'L', color: 'White' }, 8, 40],
      ['TEE-BLK-M', { size: 'M', color: 'Black' }, 8, 30],
    ],
  },
];

/** Fills an empty shop. Does nothing if it already has categories or products. */
export async function seed(source: DataSource): Promise<boolean> {
  if ((await source.manager.count(Category)) || (await source.manager.count(Product))) return false;

  await source.transaction(async (db) => {
    const category = async (name: string, parentId: string | null = null) =>
      (await db.save(db.create(Category, { name, parentId, slug: await uniqueSlug(db, Category, name) }))).id;

    const electronics = await category('Electronics');
    const ids: Record<string, string> = {
      Smartphones: await category('Smartphones', electronics),
      Accessories: await category('Accessories', electronics),
      Clothing: await category('Clothing'),
    };

    for (const item of PRODUCTS) {
      const { id: productId } = await db.save(
        db.create(Product, {
          categoryId: ids[item.category],
          name: item.name,
          slug: await uniqueSlug(db, Product, item.name),
          description: item.description,
          status: 'active',
        }),
      );
      await db.insert(ProductImage, { productId, url: item.image, altText: item.name, position: 0 });
      await db.insert(
        ProductVariant,
        item.variants.map(([sku, options, dollars, stock]) => ({
          productId,
          sku,
          options,
          priceCents: dollars * 100,
          stock,
        })),
      );
    }
  });
  return true;
}
