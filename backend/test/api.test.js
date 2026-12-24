// End-to-end test of the main shopping flow.
// Needs a database server. It uses its own database, `ecommerce_test`, and empties it.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const path = require('node:path');

const root = path.join(__dirname, '..');
require('dotenv').config({ path: path.join(root, '.env'), quiet: true });
const PORT = 4099;
const env = {
  ...process.env,
  PORT: String(PORT),
  DB_NAME: 'ecommerce_test',
  DB_SYNC: 'true',
  JWT_SECRET: 'test-only-secret-test-only-secret',
  ADMIN_EMAIL: 'admin@test.local',
  ADMIN_PASSWORD: 'admin-password-123',
};
const base = `http://localhost:${PORT}/api`;
let server;

async function call(method, url, { token, body } = {}) {
  const response = await fetch(base + url, {
    method,
    headers: {
      ...(body && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, data: text ? JSON.parse(text) : null };
}

const login = async (email, password) =>
  (await call('POST', '/auth/login', { body: { email, password } })).data.token;

function setup() {
  const run = spawnSync(process.execPath, ['dist/setup.js'], { cwd: root, env, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
}

async function openDatabase() {
  const { DataSource } = require('typeorm');
  const { databaseOptions } = require('../dist/database');
  return new DataSource({ ...databaseOptions(env), synchronize: false }).initialize();
}

before(async () => {
  assert.equal(env.DB_NAME, 'ecommerce_test'); // the next lines delete every table
  // On the very first run there is no test database yet; setup creates it.
  const db = await openDatabase().catch(() => null);
  await db?.dropDatabase();
  await db?.destroy();
  setup();

  server = spawn(process.execPath, ['dist/main.js'], { cwd: root, env });
  await new Promise((resolve, reject) => {
    let log = '';
    server.stdout.on('data', (chunk) => (log += chunk).includes('API ready') && resolve());
    server.stderr.on('data', (chunk) => (log += chunk));
    server.on('exit', () => reject(new Error(log)));
  });
});

after(() => server?.kill());

test('shopping flow', async (t) => {
  const admin = await login(env.ADMIN_EMAIL, env.ADMIN_PASSWORD);
  const registered = await call('POST', '/auth/register', {
    body: { name: 'Sok', email: 'sok@test.local', password: 'password-123' },
  });
  assert.equal(registered.status, 201);
  const customer = registered.data.token;
  let product;

  await t.test('passwords are never returned', () => {
    assert.equal(registered.data.user.passwordHash, undefined);
    assert.equal(registered.data.user.role, 'customer');
  });

  await t.test('a user cannot make themself admin', async () => {
    const result = await call('POST', '/auth/register', {
      body: { name: 'X', email: 'x@test.local', password: 'password-123', role: 'admin' },
    });
    assert.equal(result.status, 400);
  });

  await t.test('only admins manage products', async () => {
    const body = { name: '100% Test_Item', description: 'ផលិតផល', category: 'Test', priceCents: 250, stock: 3 };
    assert.equal((await call('POST', '/products', { body })).status, 401);
    assert.equal((await call('POST', '/products', { token: customer, body })).status, 403);
    const created = await call('POST', '/products', { token: admin, body });
    assert.equal(created.status, 201);
    product = created.data;
    const bad = await call('PATCH', `/products/${product.id}`, { token: admin, body: { name: null } });
    assert.equal(bad.status, 400);
  });

  await t.test('search treats % and _ as normal characters', async () => {
    const found = await call('GET', `/products?search=${encodeURIComponent('100% test_')}`);
    assert.deepEqual(found.data.items.map((p) => p.id), [product.id]);
    const categories = await call('GET', '/products/categories');
    assert.ok(categories.data.includes('Test'));
  });

  await t.test('cart checks stock', async () => {
    const tooMany = await call('PUT', '/cart/items', {
      token: customer,
      body: { productId: product.id, quantity: 4 },
    });
    assert.equal(tooMany.status, 400);
    const ok = await call('PUT', '/cart/items', {
      token: customer,
      body: { productId: product.id, quantity: 2 },
    });
    assert.equal(ok.data.totalCents, 500);
  });

  const shipping = { shippingName: 'Sok', phone: '012345678', address: 'Phnom Penh, Cambodia' };

  await t.test('double checkout creates one order and takes stock once', async () => {
    const results = await Promise.all(
      [1, 2].map(() => call('POST', '/orders', { token: customer, body: shipping })),
    );
    assert.equal(results.filter((r) => r.status === 201).length, 1, JSON.stringify(results));
    assert.equal((await call('GET', `/products/${product.id}`)).data.stock, 1);
    assert.equal((await call('GET', '/cart', { token: customer })).data.items.length, 0);
    assert.equal((await call('GET', '/orders/mine', { token: customer })).data.total, 1);
  });

  await t.test('cancelling returns stock, and only once', async () => {
    const order = (await call('GET', '/orders', { token: admin })).data.items[0];
    const url = `/orders/${order.id}/status`;
    assert.equal((await call('PATCH', url, { token: customer, body: { status: 'cancelled' } })).status, 403);
    assert.equal((await call('PATCH', url, { token: admin, body: { status: 'delivered' } })).status, 400);
    assert.equal((await call('PATCH', url, { token: admin, body: { status: 'cancelled' } })).status, 200);
    assert.equal((await call('PATCH', url, { token: admin, body: { status: 'cancelled' } })).status, 400);
    assert.equal((await call('GET', `/products/${product.id}`)).data.stock, 3);
  });

  await t.test('deleted products disappear but order history stays', async () => {
    assert.equal((await call('DELETE', `/products/${product.id}`, { token: admin })).status, 204);
    assert.equal((await call('GET', `/products/${product.id}`)).status, 404);
    const history = await call('GET', '/orders/mine', { token: customer });
    assert.equal(history.data.items[0].items[0].name, '100% Test_Item');
    assert.equal((await call('GET', '/orders/stats', { token: admin })).status, 200);
  });
});

test('bad input gets a clear error, not a server crash', async (t) => {
  const huge = '99999999999';

  await t.test('two sign-ups with one email at the same moment', async () => {
    const body = { name: 'Dara', email: 'dara@test.local', password: 'password-123' };
    const results = await Promise.all([1, 2].map(() => call('POST', '/auth/register', { body })));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  });

  await t.test('numbers too large for the database', async () => {
    const token = await login('dara@test.local', 'password-123');
    assert.equal((await call('GET', `/products/${huge}`)).status, 400);
    assert.equal((await call('GET', `/products?page=${huge}${huge}`)).status, 400);
    const item = { productId: Number(huge), quantity: 1 };
    assert.equal((await call('PUT', '/cart/items', { token, body: item })).status, 400);
    assert.equal((await call('DELETE', `/cart/items/${huge}`, { token })).status, 400);
  });

  await t.test('delivery details made only of spaces', async () => {
    const token = await login('dara@test.local', 'password-123');
    const body = { shippingName: '   ', phone: '        ', address: '          ' };
    const result = await call('POST', '/orders', { token, body });
    assert.equal(result.status, 400);
    assert.match(JSON.stringify(result.data), /shippingName/);
  });
});

test('categories, brands, promotions and staff roles', async (t) => {
  const admin = await login(env.ADMIN_EMAIL, env.ADMIN_PASSWORD);
  const stamp = Date.now();
  const registered = await call('POST', '/auth/register', {
    body: { name: 'Staff', email: `staff${stamp}@test.local`, password: 'password-123' },
  });
  const staff = registered.data.token;
  const category = `Cat ${stamp}`;
  const brand = `Brand ${stamp}`;
  const product = (
    await call('POST', '/products', {
      token: admin,
      body: { name: 'Lamp', description: '', category, brand, priceCents: 1000, stock: 5 },
    })
  ).data;

  await t.test('renaming a category renames it on products; used names stay', async () => {
    const row = (await call('GET', '/categories', { token: admin })).data.find((c) => c.name === category);
    assert.equal(row.productCount, 1);
    const url = `/categories/${row.id}`;
    assert.equal((await call('PATCH', url, { token: admin, body: { name: `${category} 2` } })).status, 200);
    assert.equal((await call('GET', `/products/${product.id}`)).data.category, `${category} 2`);
    assert.equal((await call('DELETE', url, { token: admin })).status, 409);
    assert.equal((await call('POST', '/brands', { token: admin, body: { name: brand } })).status, 409);
  });

  await t.test('a promotion lowers the price in the shop, cart and order', async () => {
    const body = { name: 'Sale', percent: 25, brand, active: true };
    const promo = await call('POST', '/promotions', { token: admin, body });
    assert.equal(promo.status, 201);
    assert.equal((await call('GET', `/products/${product.id}`)).data.salePriceCents, 750);
    const cart = await call('PUT', '/cart/items', { token: staff, body: { productId: product.id, quantity: 2 } });
    assert.equal(cart.data.totalCents, 1500);
    const shipping = { shippingName: 'Sok', phone: '012345678', address: 'Phnom Penh' };
    const order = await call('POST', '/orders', { token: staff, body: shipping });
    assert.equal(order.data.totalCents, 1500);
    assert.equal(order.data.items[0].priceCents, 750);

    const ended = { ...body, endsAt: '2000-01-01T00:00:00.000Z' };
    assert.equal((await call('PUT', `/promotions/${promo.data.id}`, { token: admin, body: ended })).status, 200);
    assert.equal((await call('GET', `/products/${product.id}`)).data.salePriceCents, null);
  });

  await t.test('staff can do only what their role allows', async () => {
    const id = registered.data.user.id;
    assert.equal((await call('GET', '/categories', { token: staff })).status, 403);
    const role = await call('POST', '/roles', {
      token: admin,
      body: { name: `Editor ${stamp}`, permissions: ['products'] },
    });
    assert.equal(role.status, 201);
    const given = await call('PATCH', `/users/${id}/role`, {
      token: admin,
      body: { role: 'staff', roleId: role.data.id },
    });
    assert.equal(given.status, 200);
    assert.equal((await call('PATCH', `/products/${product.id}`, { token: staff, body: { stock: 9 } })).status, 200);
    assert.equal((await call('GET', '/orders', { token: staff })).status, 403);
    assert.equal((await call('GET', '/promotions', { token: staff })).status, 403);
    assert.equal((await call('GET', '/roles', { token: staff })).status, 403);
    assert.equal((await call('DELETE', `/roles/${role.data.id}`, { token: admin })).status, 409);
    const me = (await call('GET', '/auth/me', { token: admin })).data;
    const own = await call('PATCH', `/users/${me.id}/role`, { token: admin, body: { role: 'customer' } });
    assert.equal(own.status, 400);
  });

  await t.test('sales per product leave out cancelled orders', async () => {
    const sold = async () => {
      const { data } = await call('GET', '/orders/product-sales', { token: admin });
      return data.products.find((row) => row.productId === product.id) ?? { units: 0, revenueCents: 0 };
    };
    const before = await sold();
    await call('PUT', '/cart/items', { token: admin, body: { productId: product.id, quantity: 2 } });
    const shipping = { shippingName: 'Sok', phone: '012345678', address: 'Phnom Penh' };
    const order = await call('POST', '/orders', { token: admin, body: shipping });
    assert.equal(order.status, 201);
    const after = await sold();
    assert.equal(after.units, before.units + 2);
    assert.equal(after.revenueCents, before.revenueCents + order.data.totalCents);

    await call('PATCH', `/orders/${order.data.id}/status`, { token: admin, body: { status: 'cancelled' } });
    assert.deepEqual(await sold(), before);
    assert.equal((await call('GET', '/orders/product-sales', { token: staff })).status, 403);
  });
});

test('the sample data matches the database design', async (t) => {
  const admin = await login(env.ADMIN_EMAIL, env.ADMIN_PASSWORD);

  await t.test('every table is seeded, and running setup again adds nothing', async () => {
    const db = await openDatabase();
    const expected = {
      roles: 4, permission_role: 4, brands: 4, vendors: 1, specification_groups: 4,
      product_variants: 2, product_variant_options: 4, product_specifications: 3, features: 4,
      coupons: 4, promotion_product: 2, payments: 2, shipments: 1, reviews: 1, wishlists: 2,
      favorites: 2, ratings: 2, notifications: 2, feedbacks: 2,
    };
    const count = async (table) => Number((await db.query(`SELECT COUNT(*) AS n FROM ${table}`))[0].n);
    // Other tests add to some tables; these they leave alone (apart from their own orders).
    for (const table of ['vendors', 'coupons', 'reviews', 'feedbacks', 'product_variants']) {
      assert.equal(await count(table), expected[table], table);
    }
    for (const table of Object.keys(expected)) assert.ok((await count(table)) >= expected[table], table);
    const users = await count('users');
    setup();
    assert.equal(await count('users'), users);
    await db.destroy();
  });

  await t.test('the two sample orders read back with the designed totals', async () => {
    const { data } = await call('GET', '/orders?pageSize=100', { token: admin });
    const byNumber = (number) => data.items.find((order) => order.orderNo === number);
    const first = byNumber('ORD-A8F2K1');
    assert.equal(first.totalCents, 88412);
    assert.equal(first.items[0].name, 'Galaxy S25 (Phantom Black / 128 GB)');
    assert.equal(first.address, 'St 360, Phnom Penh, Cambodia');
    assert.equal(first.user.name, 'Sokha Chan');
    assert.equal(byNumber('ORD-B7H3M2').totalCents, 16890);
  });

  await t.test('the flash sale and category tree work', async () => {
    const { data } = await call('GET', '/products?category=Electronics');
    const phone = data.items.find((product) => product.name === 'Galaxy S25');
    assert.equal(phone.salePriceCents, 69930);
    assert.equal(phone.brand, 'Samsung');
    assert.equal(phone.costPriceCents, undefined);
    assert.equal(phone.imageUrl, null); // no photo file yet

    const sale = (await call('GET', '/promotions', { token: admin })).data.find((p) => p.id === 1);
    const body = { name: sale.name, percent: 30, category: null, brand: null, active: true };
    const saved = await call('PUT', '/promotions/1', { token: admin, body });
    assert.equal(saved.data.appliesTo, 'specific_products');
  });

  await t.test('a vendor manages only their own store', async () => {
    const stamp = Date.now();
    const email = `vendor${stamp}@test.local`;
    const registered = await call('POST', '/auth/register', { body: { name: 'V', email, password: 'password-123' } });
    const vendor = registered.data.token;
    const role = (await call('GET', '/roles', { token: admin })).data.find((r) => r.name === 'Vendor');
    await call('PATCH', `/users/${registered.data.user.id}/role`, { token: admin, body: { role: 'staff', roleId: role.id } });
    // Has the vendor role but no store yet, so may not touch anything.
    assert.equal((await call('DELETE', '/products/1', { token: vendor })).status, 403);
    const db = await openDatabase();
    await db.query(
      `INSERT INTO vendors (user_id, store_name, slug, commission, status) VALUES (${registered.data.user.id}, 'S', 's${stamp}', 10, 'active')`,
    );
    await db.destroy();
    assert.equal((await call('DELETE', '/products/1', { token: vendor })).status, 403);
    const body = { name: 'Own item', description: '', category: 'Phones', priceCents: 100, stock: 1 };
    const own = await call('POST', '/products', { token: vendor, body });
    assert.equal(own.status, 201);
    assert.equal((await call('DELETE', `/products/${own.data.id}`, { token: vendor })).status, 204);
  });
});
