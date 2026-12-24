// The sample data, inserted in foreign-key-safe order (parents before children).
import { randomBytes } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import { DataSource, EntityManager, EntityTarget, ObjectLiteral } from 'typeorm';
import * as t from './entities';

/** Money in the tables below is written in dollars; the code stores cents. */
const usd = (dollars: number) => Math.round(dollars * 100);

async function insert<T extends ObjectLiteral>(db: EntityManager, entity: EntityTarget<T>, rows: object[]) {
  // create() runs the hooks that fill in uuids.
  await db.insert(entity, db.create(entity, rows as never) as never);
}

/** Fills an empty database. Does nothing if it already has data. */
export async function seed(source: DataSource, adminEmail: string, adminPassword: string): Promise<boolean> {
  if (await source.manager.count(t.Role)) return false;

  // Sample accounts share SEED_PASSWORD. Without it nobody can log in as them.
  const samplePassword = process.env.SEED_PASSWORD || randomBytes(24).toString('base64');
  const [adminHash, sampleHash] = await Promise.all(
    [adminPassword, samplePassword].map((password) => bcrypt.hash(password, 12)),
  );

  await source.transaction(async (db) => {
    await insert(db, t.Role, [
      { id: 1, uuid: 'r-0001', name: 'admin', displayName: 'Administrator' },
      { id: 2, uuid: 'r-0002', name: 'vendor', displayName: 'Vendor' },
      { id: 3, uuid: 'r-0003', name: 'customer', displayName: 'Customer' },
      { id: 4, uuid: 'r-0004', name: 'moderator', displayName: 'Moderator' },
    ]);
    await insert(db, t.Permission, [
      { id: 1, name: 'products.create', displayName: 'Create products', group: 'Products' },
      { id: 2, name: 'products.delete', displayName: 'Delete products', group: 'Products' },
      { id: 3, name: 'orders.view_all', displayName: 'View all orders', group: 'Orders' },
      { id: 4, name: 'reviews.approve', displayName: 'Approve reviews', group: 'Reviews' },
    ]);
    await insert(db, t.PermissionRole, [
      { id: 1, permissionId: 1, roleId: 2 },
      { id: 2, permissionId: 2, roleId: 2 },
      { id: 3, permissionId: 3, roleId: 1 },
      { id: 4, permissionId: 4, roleId: 4 },
    ]);

    const user = (id: number, email: string, firstName: string, lastName: string) => ({
      id,
      uuid: `u-000${id}`,
      email,
      firstName,
      lastName,
      passwordHash: id === 1 ? adminHash : sampleHash,
      isVerified: true,
    });
    await insert(db, t.User, [
      user(1, adminEmail, 'Admin', 'KH'),
      user(2, 'samsung@shopkh.com', 'Samsung', 'Store'),
      user(3, 'sokha@example.com', 'Sokha', 'Chan'),
      user(4, 'dara@example.com', 'Dara', 'Sok'),
    ]);
    await insert(db, t.RoleUser, [
      { id: 1, userId: 1, roleId: 1, assignedBy: null },
      { id: 2, userId: 2, roleId: 2, assignedBy: 1 },
      { id: 3, userId: 3, roleId: 3, assignedBy: 1 },
      { id: 4, userId: 4, roleId: 3, assignedBy: 1 },
    ]);
    await insert(db, t.UserAddress, [
      { id: 1, userId: 3, label: 'Home', recipient: 'Sokha Chan', street: 'St 360', city: 'Phnom Penh', country: 'Cambodia', isDefault: true },
      { id: 2, userId: 3, label: 'Office', recipient: 'Sokha Chan', street: 'St 51', city: 'Phnom Penh', country: 'Cambodia' },
      { id: 3, userId: 4, label: 'Home', recipient: 'Dara Sok', street: 'St 2004', city: 'Siem Reap', country: 'Cambodia', isDefault: true },
    ]);

    await insert(db, t.Brand, [
      { id: 1, name: 'Samsung', slug: 'samsung', countryOfOrigin: 'South Korea', isFeatured: true },
      { id: 2, name: 'Apple', slug: 'apple', countryOfOrigin: 'United States', isFeatured: true },
      { id: 3, name: 'Nike', slug: 'nike', countryOfOrigin: 'United States' },
      { id: 4, name: 'Sony', slug: 'sony', countryOfOrigin: 'Japan' },
    ]);
    // One at a time: each parent must exist before its children.
    for (const [id, parentId, level, name] of [
      [1, null, 1, 'Electronics'],
      [2, 1, 2, 'Phones'],
      [3, 2, 3, 'Smartphones'],
      [4, 2, 3, 'Accessories'],
    ] as const) {
      await insert(db, t.Category, [{ id, parentId, level, name, slug: name.toLowerCase() }]);
    }
    await insert(db, t.Vendor, [
      { id: 1, userId: 2, storeName: 'Samsung KH Store', slug: 'samsung-kh-store', commission: 10, status: 'active' },
    ]);
    await insert(db, t.SpecificationGroup, [
      { id: 1, name: 'Display', sortOrder: 1 },
      { id: 2, name: 'Battery', sortOrder: 2 },
      { id: 3, name: 'Camera', sortOrder: 3 },
      { id: 4, name: 'Connectivity', sortOrder: 4 },
    ]);

    await insert(db, t.Product, [
      { id: 1, vendorId: 1, categoryId: 3, brandId: 1, name: 'Galaxy S25', slug: 'galaxy-s25', description: 'Samsung Galaxy S25 smartphone.', priceCents: usd(999), comparePriceCents: usd(1099), stockQty: 50 },
      { id: 2, vendorId: 1, categoryId: 4, brandId: 1, name: 'Galaxy Buds', slug: 'galaxy-buds', description: 'Samsung Galaxy Buds wireless earbuds.', priceCents: usd(149), comparePriceCents: null, stockQty: 120 },
    ]);
    await insert(db, t.ProductImage, [
      { id: 1, productId: 1, url: '/img/s25-front.jpg', isPrimary: true, sortOrder: 0 },
      { id: 2, productId: 1, url: '/img/s25-back.jpg', isPrimary: false, sortOrder: 1 },
      { id: 3, productId: 2, url: '/img/buds.jpg', isPrimary: true, sortOrder: 0 },
    ]);
    await insert(db, t.VariantOptionType, [
      { id: 1, productId: 1, name: 'color', displayName: 'Color' },
      { id: 2, productId: 1, name: 'storage', displayName: 'Storage' },
    ]);
    await insert(db, t.VariantOptionValue, [
      { id: 1, optionTypeId: 1, value: 'black', label: 'Phantom Black', colorHex: '#111827' },
      { id: 2, optionTypeId: 1, value: 'blue', label: 'Icy Blue', colorHex: '#1D4ED8' },
      { id: 3, optionTypeId: 2, value: '128gb', label: '128 GB', colorHex: null },
      { id: 4, optionTypeId: 2, value: '256gb', label: '256 GB', colorHex: null },
    ]);
    await insert(db, t.ProductVariant, [
      { id: 1, productId: 1, sku: 'S25-BLK-128', name: 'Phantom Black / 128 GB', priceCents: usd(999), stockQty: 20 },
      { id: 2, productId: 1, sku: 'S25-BLU-256', name: 'Icy Blue / 256 GB', priceCents: usd(1099), stockQty: 30 },
    ]);
    await insert(db, t.ProductVariantOption, [
      { id: 1, variantId: 1, optionValueId: 1 },
      { id: 2, variantId: 1, optionValueId: 3 },
      { id: 3, variantId: 2, optionValueId: 2 },
      { id: 4, variantId: 2, optionValueId: 4 },
    ]);
    await insert(db, t.ProductAttribute, [
      { id: 1, productId: 1, attrKey: 'os', attrValue: 'Android 15' },
      { id: 2, productId: 1, attrKey: 'waterproof', attrValue: 'IP68' },
    ]);
    await insert(db, t.ProductSpecification, [
      { id: 1, productId: 1, groupId: 1, specKey: 'screen_size', value: '6.2', unit: 'inch', valueType: 'number', isHighlighted: true },
      { id: 2, productId: 1, groupId: 2, specKey: 'capacity', value: '5000', unit: 'mAh', valueType: 'number', isHighlighted: true },
      { id: 3, productId: 1, groupId: 4, specKey: 'wireless', value: 'Wi-Fi 6,Bluetooth 5.3,NFC', unit: null, valueType: 'list', isHighlighted: false },
    ]);

    await insert(db, t.Feature, [
      { id: 1, type: 'flag', name: 'live_chat_support', displayName: 'Live Chat Support', isEnabled: true },
      { id: 2, type: 'flag', name: 'crypto_payments', displayName: 'Crypto Payments', isEnabled: false },
      { id: 3, type: 'highlight', name: 'wireless_charging', displayName: 'Wireless Charging', isEnabled: true },
      { id: 4, type: 'highlight', name: 'ip68', displayName: 'IP68 Waterproof', isEnabled: true },
    ]);
    await insert(db, t.FeatureProduct, [
      { id: 1, featureId: 3, productId: 1, sortOrder: 0 },
      { id: 2, featureId: 4, productId: 1, sortOrder: 1 },
    ]);
    await insert(db, t.Coupon, [
      { id: 1, code: 'SAVE20', discountType: 'percentage', discountValue: 20, minOrderCents: null },
      { id: 2, code: 'KH10', discountType: 'fixed', discountValue: 10, minOrderCents: usd(50) },
      { id: 3, code: 'WELCOME5', discountType: 'fixed', discountValue: 5, minOrderCents: null },
      { id: 4, code: 'FLASH50', discountType: 'percentage', discountValue: 50, minOrderCents: usd(100) },
    ]);
    await insert(db, t.Promotion, [
      { id: 1, createdBy: 1, name: 'Weekend Flash Sale', type: 'percentage', discountValue: 30, appliesTo: 'specific_products', isActive: true, priority: 10 },
    ]);
    await insert(db, t.PromotionProduct, [
      { id: 1, promotionId: 1, productId: 1 },
      { id: 2, promotionId: 1, productId: 2 },
    ]);

    await insert(db, t.Order, [
      { id: 1, userId: 3, addressId: 1, couponId: 1, orderNo: 'ORD-A8F2K1', subtotalCents: usd(999), discountCents: usd(199.8), shippingFeeCents: usd(5), taxCents: usd(79.92), totalCents: usd(884.12), status: 'confirmed', paymentStatus: 'paid' },
      { id: 2, userId: 4, addressId: 3, couponId: null, orderNo: 'ORD-B7H3M2', subtotalCents: usd(149), discountCents: 0, shippingFeeCents: usd(5), taxCents: usd(14.9), totalCents: usd(168.9), status: 'pending', paymentStatus: 'unpaid' },
    ]);
    await insert(db, t.OrderItem, [
      { id: 1, orderId: 1, productId: 1, variantId: 1, vendorId: 1, productName: 'Galaxy S25', variantName: 'Phantom Black / 128 GB', unitPriceCents: usd(999), quantity: 1, subtotalCents: usd(999) },
      { id: 2, orderId: 2, productId: 2, variantId: null, vendorId: 1, productName: 'Galaxy Buds', variantName: null, unitPriceCents: usd(149), quantity: 1, subtotalCents: usd(149) },
    ]);
    await insert(db, t.Payment, [
      { id: 1, orderId: 1, method: 'credit_card', gateway: 'stripe', gatewayPaymentId: 'pi_3Nabc123', amountCents: usd(884.12), status: 'succeeded', paidAt: new Date('2026-12-20T10:15:00+07:00') },
      { id: 2, orderId: 2, method: 'cash_on_delivery', gateway: null, gatewayPaymentId: null, amountCents: usd(168.9), status: 'pending', paidAt: null },
    ]);
    await insert(db, t.Shipment, [
      { id: 1, orderId: 1, carrier: 'J&T Express', trackingNo: 'JT123456789', status: 'in_transit', shippedAt: new Date('2026-12-21T09:00:00+07:00') },
    ]);

    await insert(db, t.Review, [
      { id: 1, productId: 1, userId: 3, orderId: 1, rating: 5, title: 'Great phone', isVerified: true, isApproved: true },
    ]);
    await insert(db, t.Wishlist, [
      { id: 1, userId: 4, productId: 1 },
      { id: 2, userId: 4, productId: 2 },
    ]);
    await insert(db, t.Favorite, [
      { id: 1, userId: 3, favorableType: 'product', favorableId: 1, collection: 'Tech' },
      { id: 2, userId: 3, favorableType: 'vendor', favorableId: 1, collection: null },
    ]);
    await insert(db, t.Rating, [
      { id: 1, userId: 3, ratableType: 'vendor', ratableId: 1, score: 5, context: 'quality' },
      { id: 2, userId: 3, ratableType: 'vendor', ratableId: 1, score: 4, context: 'shipping' },
    ]);
    await insert(db, t.Notification, [
      { id: 1, userId: 3, type: 'order.placed', title: 'Order ORD-A8F2K1 placed', isRead: true },
      { id: 2, userId: 3, type: 'order.shipped', title: 'Your order is on the way', isRead: false },
    ]);
    await insert(db, t.Feedback, [
      { id: 1, userId: 3, type: 'compliment', subject: 'Fast delivery', status: 'closed', priority: 1 },
      { id: 2, userId: 4, type: 'bug_report', subject: 'Cart total looks wrong', status: 'open', priority: 3 },
    ]);

    // The rows above set their own ids, so PostgreSQL's counters must catch up.
    if (source.options.type === 'postgres') {
      for (const { tableName, primaryColumns } of source.entityMetadatas) {
        if (primaryColumns.length !== 1) continue;
        await db.query(
          `SELECT setval(pg_get_serial_sequence('${tableName}', 'id'), COALESCE(MAX(id), 1)) FROM "${tableName}"`,
        );
      }
    }
  });
  return true;
}
