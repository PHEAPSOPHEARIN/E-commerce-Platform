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

before(async () => {
  const setup = spawnSync(process.execPath, ['dist/setup.js'], { cwd: root, env, encoding: 'utf8' });
  assert.equal(setup.status, 0, setup.stderr);

  const { DataSource } = require('typeorm');
  const { databaseOptions } = require('../dist/database');
  const db = await new DataSource({ ...databaseOptions(env), synchronize: false }).initialize();
  for (const sql of [
    'DELETE FROM order_items',
    'DELETE FROM orders',
    'DELETE FROM cart_items',
    "DELETE FROM users WHERE role <> 'admin'",
  ]) {
    await db.query(sql);
  }
  await db.destroy();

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
