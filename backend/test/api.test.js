// End-to-end tests of the API.
// Needs PostgreSQL. They use their own database, `ecommerce_test`, and empty it.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { createHash, createHmac, randomUUID } = require('node:crypto');
const path = require('node:path');

const root = path.join(__dirname, '..');
require('dotenv').config({ path: path.join(root, '.env'), quiet: true });
const PORT = 4099;
const env = {
  ...process.env,
  PORT: String(PORT),
  DB_NAME: 'ecommerce_test',
  DB_SYNC: 'true',
  SHIPPING_FEE: '5',
  PAYMENT_WEBHOOK_SECRET: 'test-only-secret-test-only-secret',
  ADMIN_EMAIL: 'admin@test.local',
  ADMIN_PASSWORD: 'admin-password-123',
  BANK_NAME: 'Test Bank',
  BANK_ACCOUNT_NAME: 'Test Shop',
  BANK_ACCOUNT_NUMBER: '000 000 000',
  SLIP_DIR: path.join(root, '.tmp', 'test-slips'),
  PUBLIC_URL: `http://localhost:${PORT}`,
  QR_DIR: path.join(root, '.tmp', 'test-qr'),
  BANK_QR: '',
  GOOGLE_CLIENT_ID: 'test-client.apps.googleusercontent.com',
};
const base = `http://localhost:${PORT}/api`;
let server;
let db;

async function call(method, url, { token, cart, body, headers, raw } = {}) {
  const response = await fetch(base + url, {
    method,
    headers: {
      ...((body || raw) && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(cart && { 'X-Cart-Token': cart }),
      ...headers,
    },
    body: raw ?? (body && JSON.stringify(body)),
  });
  const text = await response.text();
  return { status: response.status, data: text ? JSON.parse(text) : null };
}

/** Like `call`, but the request must succeed. */
async function ok(method, url, options) {
  const result = await call(method, url, options);
  assert.ok(result.status < 300, `${method} ${url} -> ${result.status} ${JSON.stringify(result.data)}`);
  return result.data;
}

const login = (email, password, cart) => ok('POST', '/auth/login', { cart, body: { email, password } });
const register = async (cart) => {
  const email = `user-${randomUUID()}@test.local`;
  return ok('POST', '/auth/register', { cart, body: { name: 'Sok', email, password: 'password-123' } });
};

/** A logged-in account made in the database: registering is rate limited. */
async function account(email = `user-${randomUUID()}@test.local`) {
  const passwordHash = await require('bcryptjs').hash('password-123', 4);
  const [user] = await db.query(
    "INSERT INTO users (email, password_hash, name) VALUES ($1, $2, 'Sok') RETURNING id, email",
    [email, passwordHash],
  );
  const token = randomUUID();
  await db.query(
    "INSERT INTO auth_tokens (user_id, kind, token_hash, expires_at) VALUES ($1, 'session', $2, now() + interval '1 day')",
    [user.id, createHash('sha256').update(token).digest('hex')],
  );
  return { token, user };
}

const address = { recipient: 'Sok', phone: '012345678', line1: 'Street 360', city: 'Phnom Penh', country: 'KH' };
const checkout = (token, extra = {}) =>
  call('POST', '/orders', { token, body: { requestKey: randomUUID(), address, ...extra } });

const PNG = Buffer.from('89504e470d0a1a0a0000000d', 'hex');
async function sendSlip(token, order, data = PNG) {
  const form = new FormData();
  form.append('slip', new Blob([data], { type: 'image/png' }), 'slip.png');
  const response = await fetch(`${base}/orders/${order.number}/slip`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  return { status: response.status, data: await response.json() };
}
const waitingSlip = async (admin, order) =>
  (await ok('GET', '/admin/payments?pageSize=100', { token: admin })).items.find((p) => p.order.number === order.number);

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
  const old = await openDatabase().catch(() => null);
  if (old) {
    await old.query('DROP SCHEMA public CASCADE');
    await old.query('CREATE SCHEMA public');
    await old.destroy();
  }
  setup();
  db = await openDatabase();

  server = spawn(process.execPath, ['dist/main.js'], { cwd: root, env });
  await new Promise((resolve, reject) => {
    let log = '';
    server.stdout.on('data', (chunk) => (log += chunk).includes('API ready') && resolve());
    server.stderr.on('data', (chunk) => (log += chunk));
    server.on('exit', () => reject(new Error(log)));
  });
});

after(async () => {
  server?.kill();
  await db?.destroy();
});

/** A new active product with one variant. */
async function makeProduct(admin, variant = {}, fields = {}) {
  const category = (await ok('GET', '/categories'))[0];
  return ok('POST', '/products', {
    token: admin,
    body: {
      name: 'Test item',
      description: 'ផលិតផល',
      categoryId: category.id,
      status: 'active',
      images: [],
      variants: [{ sku: `SKU-${randomUUID()}`, options: {}, priceCents: 1000, stock: 5, ...variant }],
      ...fields,
    },
  });
}
const stockOf = async (productId) => (await ok('GET', `/products/${productId}`)).stock;

test('the tables match the design', async () => {
  const tables = await db.query("SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public'");
  assert.deepEqual(tables.map((t) => t.name).sort(), [
    'addresses', 'auth_tokens', 'cart_items', 'carts', 'categories', 'order_items', 'orders',
    'payments', 'product_images', 'product_variants', 'products', 'shop_applications', 'users',
    'webhook_events',
  ]);
  const insert = "INSERT INTO users (email, password_hash, name) VALUES ('Upper@test.local', 'x', 'x')";
  await assert.rejects(db.query(insert), /violates check constraint/);
  await assert.rejects(db.query('INSERT INTO carts DEFAULT VALUES'), /violates check constraint/);
  const before = await db.query('SELECT COUNT(*) FROM products');
  setup();
  assert.deepEqual(await db.query('SELECT COUNT(*) FROM products'), before);
});

test('accounts and sessions', async (t) => {
  const user = await register();
  assert.equal(user.user.passwordHash, undefined);
  assert.equal(user.user.role, 'customer');

  await t.test('a user cannot make themself admin', async () => {
    const body = { name: 'X', email: 'x@test.local', password: 'password-123', role: 'admin' };
    assert.equal((await call('POST', '/auth/register', { body })).status, 400);
  });

  await t.test('two sign-ups with one email at the same moment', async () => {
    const body = { name: 'Dara', email: 'Dara@Test.local', password: 'password-123' };
    const results = await Promise.all([1, 2].map(() => call('POST', '/auth/register', { body })));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    assert.equal((await login('dara@test.local', 'password-123')).user.email, 'dara@test.local');
  });

  await t.test('only a hash of the session token is stored, and log out ends it', async () => {
    const rows = await db.query('SELECT token_hash FROM auth_tokens');
    assert.ok(rows.every((row) => row.token_hash !== user.token));
    assert.equal((await call('GET', '/auth/me', { token: user.token })).status, 200);
    assert.equal((await call('POST', '/auth/logout', { token: user.token })).status, 204);
    assert.equal((await call('GET', '/auth/me', { token: user.token })).status, 401);
  });

  await t.test('an expired session is refused', async () => {
    const other = await register();
    await db.query("UPDATE auth_tokens SET expires_at = now() - interval '1 minute' WHERE user_id = $1", [other.user.id]);
    assert.equal((await call('GET', '/auth/me', { token: other.token })).status, 401);
  });
});

test('categories and products', async (t) => {
  const { token: admin } = await login(env.ADMIN_EMAIL, env.ADMIN_PASSWORD);
  const { token: customer } = await register();

  await t.test('a category includes its sub-categories', async () => {
    const categories = await ok('GET', '/categories');
    const electronics = categories.find((c) => c.name === 'Electronics');
    assert.equal(electronics.productCount, 2);
    const found = await ok('GET', `/products?category=${electronics.slug}`);
    assert.deepEqual(found.items.map((p) => p.name).sort(), ['Galaxy Buds', 'Galaxy S25']);
    assert.equal((await ok('GET', '/products?category=nothing')).total, 0);

    const phones = categories.find((c) => c.name === 'Smartphones');
    const url = `/categories/${electronics.id}`;
    const inside = { name: 'Electronics', parentId: phones.id };
    assert.equal((await call('PATCH', url, { token: admin, body: inside })).status, 400);
    assert.equal((await call('DELETE', url, { token: admin })).status, 409);
  });

  await t.test('only admins manage the shop', async () => {
    assert.equal((await call('POST', '/categories', { body: { name: 'A' } })).status, 401);
    assert.equal((await call('POST', '/categories', { token: customer, body: { name: 'A' } })).status, 403);
    assert.equal((await call('GET', '/products/all', { token: customer })).status, 403);
    assert.equal((await call('GET', '/users', { token: customer })).status, 403);
    assert.equal((await call('GET', '/orders', { token: customer })).status, 403);
  });

  await t.test('drafts and archived products are hidden from the shop', async () => {
    const draft = await makeProduct(admin, {}, { status: 'draft' });
    assert.equal((await call('GET', `/products/${draft.id}`)).status, 404);
    await ok('PATCH', `/products/${draft.id}`, { token: admin, body: { status: 'active' } });
    assert.equal((await call('GET', `/products/${draft.id}`)).status, 200);
    assert.equal((await call('DELETE', `/products/${draft.id}`, { token: admin })).status, 204);
    assert.equal((await call('GET', `/products/${draft.id}`)).status, 404);
    const all = await ok('GET', '/products/all?pageSize=100', { token: admin });
    assert.equal(all.items.find((p) => p.id === draft.id).status, 'archived');
  });

  await t.test('variants: unique SKU, bad input, and ordered ones stay', async () => {
    const product = await makeProduct(admin, { options: { size: 'M' }, priceCents: 700 });
    const [variant] = product.variants;
    const patch = (variants) => call('PATCH', `/products/${product.id}`, { token: admin, body: { variants } });

    assert.equal((await patch([])).status, 400);
    assert.equal((await patch([{ ...variant, stock: -1 }])).status, 400);
    assert.equal((await patch([{ ...variant, options: { size: 5 } }])).status, 400);
    assert.equal((await patch([variant, { sku: 'TEE-WHT-M', options: {}, priceCents: 1, stock: 1 }])).status, 409);

    await ok('PUT', '/cart/items', { token: customer, body: { variantId: variant.id, quantity: 1 } });
    assert.equal((await checkout(customer)).status, 201);
    const other = { sku: `SKU-${randomUUID()}`, options: {}, priceCents: 900, stock: 1 };
    assert.equal((await patch([other])).status, 409);
    const added = await patch([variant, other]);
    assert.equal(added.status, 200);
    assert.equal(added.data.priceCents, 700);
    assert.equal(added.data.maxPriceCents, 900);
  });

  await t.test('search treats % and _ as normal characters', async () => {
    const product = await makeProduct(admin, {}, { name: '100% Test_Item' });
    const found = await ok('GET', `/products?search=${encodeURIComponent('100% test_')}`);
    assert.deepEqual(found.items.map((p) => p.id), [product.id]);
  });

  await t.test('a bad id is a clear error', async () => {
    assert.equal((await call('GET', '/products/123')).status, 400);
    assert.equal((await call('GET', `/products/${randomUUID()}`)).status, 404);
  });
});

test('cart, checkout and order status', async (t) => {
  const { token: admin } = await login(env.ADMIN_EMAIL, env.ADMIN_PASSWORD);
  const product = await makeProduct(admin);
  const variantId = product.variants[0].id;
  const put = (who, quantity) => call('PUT', '/cart/items', { ...who, body: { variantId, quantity } });
  const setStatus = (order, status) => call('PATCH', `/orders/${order.id}/status`, { token: admin, body: { status } });

  await t.test("a guest's cart moves to the account at log in", async () => {
    assert.equal((await put({}, 6)).status, 400); // only 5 in stock
    const first = await put({}, 2);
    const cart = first.data.cartToken;
    assert.ok(cart);
    assert.equal(first.data.totalCents, 2500); // 2 x $10 and $5 shipping
    assert.equal((await ok('GET', '/cart')).items.length, 0);

    const { token } = await register(cart);
    assert.equal((await ok('GET', '/cart', { token })).items[0].quantity, 2);
    assert.equal((await ok('GET', '/cart', { cart })).items.length, 0);
  });

  await t.test('a double tap makes one order and takes stock once', async () => {
    const { token } = await register();
    await put({ token }, 2);
    const requestKey = randomUUID();
    const [a, b] = await Promise.all([1, 2].map(() => checkout(token, { requestKey })));
    assert.equal(a.status, 201, JSON.stringify(a.data));
    assert.equal(b.status, 201, JSON.stringify(b.data));
    assert.equal(a.data.id, b.data.id);
    assert.equal(a.data.status, 'pending_payment');
    assert.equal(a.data.totalCents, a.data.subtotalCents + a.data.shippingCents);
    assert.equal(a.data.shippingAddress.city, 'Phnom Penh');
    assert.equal(await stockOf(product.id), 3);
    assert.equal((await ok('GET', '/orders/mine', { token })).total, 1);
    assert.equal((await ok('GET', '/addresses', { token })).length, 1);

    // Another customer cannot reach this order through its key.
    const other = await register();
    assert.equal((await checkout(other.token, { requestKey })).status, 409);

    assert.equal((await setStatus(a.data, 'shipped')).status, 400);
    assert.equal((await setStatus(a.data, 'cancelled')).status, 200);
    assert.equal((await setStatus(a.data, 'cancelled')).status, 400);
    assert.equal(await stockOf(product.id), 5);
  });

  await t.test('checkout needs stock and a proper address', async () => {
    const [first, second] = [await register(), await register()];
    await put({ token: first.token }, 5);
    await put({ token: second.token }, 1);
    const noAddress = await call('POST', '/orders', { token: first.token, body: { requestKey: randomUUID() } });
    assert.equal(noAddress.status, 400);
    const spaces = await checkout(first.token, { address: { ...address, line1: '     ' } });
    assert.equal(spaces.status, 400);
    const order = await checkout(first.token);
    assert.equal(order.status, 201);
    assert.equal((await checkout(second.token)).status, 409);
    assert.equal((await ok('GET', '/cart', { token: second.token })).items.length, 1);
    await setStatus(order.data, 'cancelled');
  });

  await t.test('a saved address can be used, but only your own', async () => {
    const [mine, other] = [await register(), await register()];
    await put({ token: mine.token }, 1);
    const order = (await checkout(mine.token)).data;
    const [saved] = await ok('GET', '/addresses', { token: mine.token });
    await put({ token: other.token }, 1);
    assert.equal((await checkout(other.token, { address: undefined, addressId: saved.id })).status, 404);
    await put({ token: mine.token }, 1);
    assert.equal((await checkout(mine.token, { address: undefined, addressId: saved.id })).status, 201);
    await setStatus(order, 'cancelled');
  });

  await t.test('paying, shipping and sales figures', async () => {
    const { token } = await register();
    const item = await makeProduct(admin);
    await ok('PUT', '/cart/items', { token, body: { variantId: item.variants[0].id, quantity: 2 } });
    const order = (await checkout(token)).data;
    const sold = async () => {
      const data = await ok('GET', '/orders/product-sales', { token: admin });
      return data.products.find((row) => row.productId === item.id)?.units ?? 0;
    };
    assert.equal(await sold(), 0);
    const before = (await ok('GET', '/orders/stats', { token: admin })).revenueCents;
    assert.equal((await setStatus(order, 'paid')).status, 400); // only a slip or a provider can do this
    assert.equal((await sendSlip(token, order)).status, 201);
    const slip = await waitingSlip(admin, order);
    await ok('POST', `/admin/payments/${slip.id}/approve`, { token: admin, body: { bankReference: `TRX-${order.number}` } });
    for (const status of ['shipped', 'delivered']) assert.equal((await setStatus(order, status)).status, 200);
    assert.equal(await sold(), 2);
    assert.equal((await ok('GET', '/orders/stats', { token: admin })).revenueCents, before + order.totalCents);
    const payments = await db.query('SELECT provider, status, amount FROM payments WHERE order_id = $1', [order.id]);
    assert.deepEqual(payments, [{ provider: 'bank_transfer', status: 'succeeded', amount: order.totalCents }]);
  });
});

test('payment messages', async (t) => {
  const { token: admin } = await login(env.ADMIN_EMAIL, env.ADMIN_PASSWORD);
  const product = await makeProduct(admin);
  const { token } = await register();
  const newOrder = async () => {
    await ok('PUT', '/cart/items', { token, body: { variantId: product.variants[0].id, quantity: 1 } });
    return (await checkout(token)).data;
  };
  const send = (order, fields = {}, secret = env.PAYMENT_WEBHOOK_SECRET) => {
    const raw = JSON.stringify({
      eventId: randomUUID(),
      orderNumber: order.number,
      providerRef: `ref-${order.number}`,
      status: 'succeeded',
      amount: order.totalCents,
      ...fields,
    });
    const signature = createHmac('sha256', secret).update(raw).digest('hex');
    return call('POST', '/webhooks/payments/testpay', { raw, headers: { 'X-Signature': signature } });
  };
  const read = async (order) =>
    (await ok('GET', '/orders/mine?pageSize=100', { token })).items.find((o) => o.id === order.id);

  await t.test('a wrong signature changes nothing', async () => {
    const order = await newOrder();
    assert.equal((await send(order, {}, 'another-secret-another-secret-12345')).status, 401);
    assert.equal((await read(order)).status, 'pending_payment');
  });

  await t.test('a payment marks the order paid, once', async () => {
    const order = await newOrder();
    const eventId = randomUUID();
    assert.deepEqual((await send(order, { eventId })).data, { received: true });
    assert.deepEqual((await send(order, { eventId })).data, { duplicate: true });
    assert.deepEqual((await send(order, { status: 'failed' })).data, { ignored: true });
    assert.equal((await read(order)).status, 'paid');
    assert.equal((await read(order)).needsRefund, false);

    await send(order, { status: 'refunded' });
    assert.equal((await read(order)).status, 'refunded');
  });

  await t.test('a wrong amount or a cancelled order asks for a refund', async () => {
    const short = await newOrder();
    await send(short, { amount: 1 });
    assert.equal((await read(short)).status, 'pending_payment');
    assert.equal((await read(short)).needsRefund, true);

    const late = await newOrder();
    await ok('PATCH', `/orders/${late.id}/status`, { token: admin, body: { status: 'cancelled' } });
    await send(late);
    assert.equal((await read(late)).status, 'cancelled');
    assert.equal((await read(late)).needsRefund, true);
    await ok('PATCH', `/orders/${late.id}/status`, { token: admin, body: { status: 'refunded' } });
    assert.equal((await read(late)).needsRefund, false);
  });
});

test('bank transfer slips', async (t) => {
  const { token: admin } = await login(env.ADMIN_EMAIL, env.ADMIN_PASSWORD);
  const product = await makeProduct(admin, { stock: 20 });
  const { token } = await register();
  const other = await register();
  const newOrder = async () => {
    await ok('PUT', '/cart/items', { token, body: { variantId: product.variants[0].id, quantity: 1 } });
    return (await checkout(token)).data;
  };
  const view = (order) => ok('GET', `/orders/${order.number}`, { token });
  const answer = (slip, action, body) => call('POST', `/admin/payments/${slip.id}/${action}`, { token: admin, body });
  const hoursLeft = (order) => (new Date(order.expiresAt) - Date.now()) / 3_600_000;
  const makeLate = (order) => db.query("UPDATE orders SET expires_at = now() - interval '1 minute' WHERE id = $1", [order.id]);
  const { cancelExpiredOrders } = require('../dist/slip-payments');

  await t.test('a new order shows where to pay and for how long', async () => {
    const order = await view(await newOrder());
    assert.ok(hoursLeft(order) > 23.9 && hoursLeft(order) <= 24);
    assert.deepEqual(order.bank, { name: 'Test Bank', accountName: 'Test Shop', accountNumber: '000 000 000' });
    assert.equal(order.slip, null);
    const theirs = await call('GET', `/orders/${order.number}`, { token: other.token });
    assert.equal(theirs.status, 404);
    assert.equal(theirs.data.code, 'order_not_found');
    assert.equal((await sendSlip(other.token, order)).status, 404);
  });

  await t.test('only a real photo of at most 5 MB is taken, one at a time', async () => {
    const order = await newOrder();
    assert.equal((await sendSlip(token, order, Buffer.from('<svg/>'))).data.code, 'invalid_slip');
    const big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]);
    assert.equal((await sendSlip(token, order, big)).status, 413);
    const sent = await sendSlip(token, order);
    assert.equal(sent.status, 201);
    assert.equal(sent.data.slip.status, 'submitted');
    assert.equal(sent.data.status, 'pending_payment');
    assert.equal((await sendSlip(token, order)).data.code, 'slip_already_waiting');

    const photo = await fetch(sent.data.slip.url);
    assert.equal(photo.status, 200);
    assert.equal(photo.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await photo.arrayBuffer()), PNG);
    assert.equal((await fetch(sent.data.slip.url.replace(/.{4}$/, '0000'))).status, 403);
    assert.equal((await fetch(sent.data.slip.url.replace(/expires=\d+/, 'expires=9999999999999'))).status, 403);

    const refused = await call('GET', '/admin/payments', { token });
    assert.equal(refused.status, 403);
    assert.equal(refused.data.code, 'not_admin');
  });

  await t.test('a rejected slip gives 24 more hours and can be sent again', async () => {
    const order = await newOrder();
    await sendSlip(token, order);
    const slip = await waitingSlip(admin, order);
    assert.equal((await answer(slip, 'reject', { reason: '  ' })).data.code, 'reason_required');
    await makeLate(order);
    assert.equal((await answer(slip, 'reject', { reason: 'No money received' })).status, 204);
    assert.equal((await answer(slip, 'approve', { bankReference: 'LATE' })).data.code, 'payment_not_waiting');
    const after = await view(order);
    assert.equal(after.status, 'pending_payment');
    assert.equal(after.slip.status, 'failed');
    assert.equal(after.slip.rejectReason, 'No money received');
    assert.ok(hoursLeft(after) > 23.9);
    assert.equal((await sendSlip(token, order)).status, 201);
  });

  await t.test('one bank reference pays one order', async () => {
    const [first, second] = [await newOrder(), await newOrder()];
    await sendSlip(token, first);
    await sendSlip(token, second);
    const slip = await waitingSlip(admin, first);
    assert.equal((await answer(slip, 'approve', {})).data.code, 'reference_required');
    assert.equal((await answer(slip, 'approve', { bankReference: 'ab 123' })).status, 204);
    assert.equal((await answer(slip, 'approve', { bankReference: 'ab 124' })).data.code, 'payment_not_waiting');
    assert.equal((await view(first)).status, 'paid');
    assert.equal((await sendSlip(token, first)).data.code, 'order_not_payable');

    const again = await answer(await waitingSlip(admin, second), 'approve', { bankReference: 'AB123' });
    assert.equal(again.status, 409);
    assert.equal(again.data.code, 'reference_already_used');
    assert.equal((await view(second)).status, 'pending_payment');
  });

  await t.test('late orders are cancelled, but not while a slip waits', async () => {
    const [unpaid, waiting] = [await newOrder(), await newOrder()];
    await sendSlip(token, waiting);
    await makeLate(unpaid);
    await makeLate(waiting);
    const before = await stockOf(product.id);
    assert.equal((await sendSlip(token, unpaid)).data.code, 'order_not_payable');
    await cancelExpiredOrders(db);
    assert.equal((await view(unpaid)).status, 'cancelled');
    assert.equal((await view(waiting)).status, 'pending_payment');
    assert.equal(await stockOf(product.id), before + 1);

    const cancel = () => call('PATCH', `/orders/${waiting.id}/status`, { token: admin, body: { status: 'cancelled' } });
    assert.equal((await cancel()).status, 409);
    await answer(await waitingSlip(admin, waiting), 'reject', { reason: 'Wrong amount' });
    assert.equal((await cancel()).status, 200);
  });
});

test('shop applications', async (t) => {
  const { token: admin } = await login(env.ADMIN_EMAIL, env.ADMIN_PASSWORD);
  const { token } = await register();
  const other = await register();
  const form = { shopName: 'Sok Store', phone: '012345678', address: 'Street 360, Phnom Penh', description: 'Clothes' };
  const apply = (who, fields = {}) => call('POST', '/shop-applications', { token: who, body: { ...form, ...fields } });
  const mine = async () => (await ok('GET', '/shop-applications/mine', { token })).application;
  const answer = (id, action, body) => call('POST', `/admin/shop-applications/${id}/${action}`, { token: admin, body });
  let first;

  await t.test('a customer applies once and cannot approve it', async () => {
    assert.equal(await mine(), null);
    assert.equal((await apply()).status, 401);
    assert.equal((await apply(token, { shopName: '   ' })).status, 400);
    assert.equal((await apply(token, { status: 'approved' })).status, 400);
    const sent = await apply(token);
    assert.equal(sent.status, 201);
    first = sent.data.application;
    assert.equal(first.status, 'pending');
    assert.equal((await apply(token, { shopName: 'Another' })).data.code, 'application_exists');
    assert.equal((await apply(other.token, { shopName: 'sok  STORE' })).data.code, 'shop_name_taken');
    const refused = await call('POST', `/admin/shop-applications/${first.id}/approve`, { token });
    assert.equal(refused.status, 403);
    assert.equal((await call('GET', '/admin/shop-applications', { token })).status, 403);
  });

  await t.test('a rejection needs a reason, and the customer can apply again', async () => {
    assert.equal((await answer(first.id, 'reject', { reason: ' ' })).data.code, 'reason_required');
    assert.equal((await answer(first.id, 'reject', { reason: 'Phone does not answer' })).status, 204);
    assert.equal((await mine()).rejectReason, 'Phone does not answer');
    assert.equal((await answer(first.id, 'approve')).data.code, 'application_not_waiting');
    assert.equal((await apply(token)).status, 201);
  });

  await t.test('an admin approves a waiting application', async () => {
    const waiting = await ok('GET', '/admin/shop-applications', { token: admin });
    assert.equal(waiting.total, 1);
    assert.equal(waiting.items[0].applicant.name, 'Sok');
    assert.equal(waiting.items[0].applicant.passwordHash, undefined);
    assert.equal((await answer(waiting.items[0].id, 'approve')).status, 204);
    assert.equal((await mine()).status, 'approved');
    assert.equal((await apply(token, { shopName: 'Second shop' })).data.code, 'application_exists');
    assert.equal((await answer(randomUUID(), 'approve')).status, 404);
  });
});

test('a shop sells and is paid to its own QR code', async (t) => {
  const { token: admin } = await login(env.ADMIN_EMAIL, env.ADMIN_PASSWORD);
  const owner = await account();
  const rival = await account();
  const buyer = await account();
  const openShop = async (who, shopName) => {
    const body = { shopName, phone: '012345678', address: 'Street 1', description: 'Things' };
    const { application } = await ok('POST', '/shop-applications', { token: who.token, body });
    await ok('POST', `/admin/shop-applications/${application.id}/approve`, { token: admin });
  };
  const uploadQr = async (who, data = PNG) => {
    const form = new FormData();
    form.append('qr', new Blob([data], { type: 'image/png' }), 'qr.png');
    const response = await fetch(`${base}/my-shop/qr`, { method: 'POST', headers: { Authorization: `Bearer ${who.token}` }, body: form });
    return { status: response.status, data: await response.json() };
  };
  const categoryId = (await ok('GET', '/categories'))[0].id;
  const item = (name) => ({
    name, description: '', categoryId, status: 'active', images: [],
    variants: [{ sku: `SKU-${randomUUID()}`, options: {}, priceCents: 2000, stock: 5 }],
  });
  let product;

  await t.test('only an approved shop has a dashboard', async () => {
    const refused = await call('GET', '/my-shop', { token: owner.token });
    assert.equal(refused.data.code, 'no_shop');
    await openShop(owner, 'Dara Phones');
    await openShop(rival, 'Rival Phones');
    assert.equal((await ok('GET', '/my-shop', { token: owner.token })).qrUrl, null);
  });

  await t.test('nothing is sold before there is a QR code', async () => {
    const early = await call('POST', '/my-shop/products', { token: owner.token, body: item('Phone case') });
    assert.equal(early.data.code, 'qr_required');
    assert.equal((await uploadQr(owner, Buffer.from('<svg/>'))).data.code, 'invalid_image');
    const { data } = await uploadQr(owner);
    const photo = await fetch(data.qrUrl);
    assert.equal(photo.headers.get('content-type'), 'image/png');
    assert.equal((await fetch(`${base}/shop-qr/..%2F..%2F.env`)).status, 404);
    product = await ok('POST', '/my-shop/products', { token: owner.token, body: item('Phone case') });
    assert.equal(product.shopName, 'Dara Phones');
  });

  await t.test('a shop cannot touch products that are not its own', async () => {
    const own = await makeProduct(admin);
    for (const id of [product.id, own.id]) {
      const changed = await call('PATCH', `/my-shop/products/${id}`, { token: rival.token, body: { name: 'Mine' } });
      assert.equal(changed.status, 404);
      assert.equal((await call('DELETE', `/my-shop/products/${id}`, { token: rival.token })).status, 404);
    }
    assert.equal((await ok('GET', '/my-shop/products', { token: rival.token })).total, 0);
    assert.equal((await ok('GET', '/my-shop/products', { token: owner.token })).total, 1);
  });

  await t.test('each shop gets its own order, is paid to its QR and checks its own slips', async () => {
    const siteProduct = await makeProduct(admin);
    for (const variantId of [product.variants[0].id, siteProduct.variants[0].id]) {
      await ok('PUT', '/cart/items', { token: buyer.token, body: { variantId, quantity: 1 } });
    }
    assert.equal((await ok('GET', '/cart', { token: buyer.token })).shippingCents, 1000);
    const requestKey = randomUUID();
    const placed = (await checkout(buyer.token, { requestKey })).data;
    assert.equal(placed.orderNumbers.length, 2);
    assert.deepEqual((await checkout(buyer.token, { requestKey })).data.orderNumbers, placed.orderNumbers);

    const views = await Promise.all(placed.orderNumbers.map((n) => ok('GET', `/orders/${n}`, { token: buyer.token })));
    const theirs = views.find((o) => o.shopName === 'Dara Phones');
    const site = views.find((o) => !o.shopName);
    assert.equal(theirs.totalCents, 2500);
    assert.equal(theirs.bank, null);
    assert.ok(theirs.qrUrl);
    assert.equal(site.qrUrl, null);
    assert.equal(site.bank.name, 'Test Bank');

    assert.equal((await sendSlip(buyer.token, theirs)).status, 201);
    // The admin cannot see the shop's bank account, and another shop may not answer.
    assert.equal(await waitingSlip(admin, theirs), undefined);
    assert.equal((await ok('GET', '/my-shop/orders', { token: rival.token })).total, 0);
    const [order] = (await ok('GET', '/my-shop/orders', { token: owner.token })).items;
    assert.equal(order.number, theirs.number);
    const approve = (path, token) => call('POST', `${path}/${order.slip.id}/approve`, { token, body: { bankReference: 'QR-1' } });
    assert.equal((await approve('/admin/payments', admin)).status, 404);
    assert.equal((await approve('/my-shop/payments', rival.token)).status, 404);
    assert.equal((await approve('/my-shop/payments', buyer.token)).status, 403);
    assert.equal((await approve('/my-shop/payments', owner.token)).status, 204);

    const ship = (token) => call('PATCH', `/my-shop/orders/${order.id}/status`, { token, body: { status: 'shipped' } });
    assert.equal((await ship(rival.token)).status, 404);
    assert.equal((await ship(owner.token)).data.status, 'shipped');
  });

  await t.test('the shop\'s money is not counted as the website\'s revenue', async () => {
    const before = await ok('GET', '/orders/stats', { token: admin });
    const [{ total }] = await db.query(
      "SELECT SUM(total)::int AS total FROM orders WHERE shop_id IS NOT NULL AND status IN ('paid', 'shipped', 'delivered')",
    );
    assert.equal(total, 2500);
    assert.equal(before.shopSalesCents, total);
  });

  await t.test('product photos are uploaded by their owner only', async () => {
    const upload = async (url, who, data = PNG) => {
      const form = new FormData();
      form.append('image', new Blob([data], { type: 'image/png' }), 'photo.png');
      const response = await fetch(base + url, { method: 'POST', headers: { Authorization: `Bearer ${who}` }, body: form });
      return { status: response.status, data: await response.json() };
    };
    assert.equal((await upload('/products/images', owner.token)).status, 403);
    assert.equal((await upload('/my-shop/images', buyer.token)).status, 403);
    assert.equal((await upload('/my-shop/images', owner.token, Buffer.from('<svg/>'))).status, 400);
    for (const [url, who] of [['/my-shop/images', owner.token], ['/products/images', admin]]) {
      const saved = await upload(url, who);
      assert.equal(saved.status, 201);
      const photo = await fetch(env.PUBLIC_URL + saved.data.url);
      assert.deepEqual(Buffer.from(await photo.arrayBuffer()), PNG);
      require('node:fs').unlinkSync(path.join(root, 'public', saved.data.url));
    }
  });
});

test('roles', async (t) => {
  // Logging in is rate limited, so this master is made in the database.
  const boss = await account();
  await db.query("UPDATE users SET role = 'master' WHERE id = $1", [boss.user.id]);
  const { token: master, user } = boss;
  const staff = await account();
  const person = await account();
  const give = (token, id, role) => call('PATCH', `/users/${id}/role`, { token, body: { role } });
  const roleOf = async (who) => (await ok('GET', '/auth/me', { token: who.token })).role;

  await t.test('the setup account is the master', async () => {
    const [setupAccount] = await db.query('SELECT role FROM users WHERE email = $1', [env.ADMIN_EMAIL]);
    assert.equal(setupAccount.role, 'master');
  });

  await t.test('an admin runs the dashboard but cannot change roles', async () => {
    assert.equal((await give(master, staff.user.id, 'admin')).status, 200);
    assert.equal((await call('GET', '/users', { token: staff.token })).status, 200);
    assert.equal((await give(staff.token, person.user.id, 'admin')).data.code, 'not_master');
    assert.equal((await give(staff.token, user.id, 'customer')).status, 403);
    assert.equal((await give(master, user.id, 'customer')).status, 400);
    assert.equal((await give(master, person.user.id, 'shop')).status, 400);
  });

  await t.test('approving a shop gives the shop role, and it stays', async () => {
    const [application] = await db.query(
      `INSERT INTO shop_applications (user_id, shop_name, name_key, phone, address, description)
       VALUES ($1, 'Role Shop', 'role shop', '012345678', 'Street 2', 'Things') RETURNING id`,
      [person.user.id],
    );
    assert.equal(await roleOf(person), 'customer');
    await ok('POST', `/admin/shop-applications/${application.id}/approve`, { token: staff.token });
    assert.equal(await roleOf(person), 'shop');
    assert.equal((await call('GET', '/users', { token: person.token })).status, 403);
    assert.equal((await give(master, person.user.id, 'customer')).data.role, 'shop');
  });
});

test('the master manages users', async (t) => {
  const boss = await account();
  await db.query("UPDATE users SET role = 'master' WHERE id = $1", [boss.user.id]);
  const staff = await account();
  await db.query("UPDATE users SET role = 'admin' WHERE id = $1", [staff.user.id]);
  const send = (method, url, body, token = boss.token) => call(method, url, { token, body });
  const body = { name: 'Nary', email: 'nary@test.local', password: 'password-123', role: 'customer' };
  let id;

  await t.test('add and edit', async () => {
    assert.equal((await send('POST', '/users', body, staff.token)).data.code, 'not_master');
    const made = await send('POST', '/users', body);
    assert.equal(made.status, 201);
    assert.equal(made.data.passwordHash, undefined);
    id = made.data.id;
    assert.equal((await send('POST', '/users', body)).status, 409);
    assert.equal((await send('PATCH', `/users/${id}`, { name: 'Nary S' })).data.name, 'Nary S');
    assert.equal((await send('PATCH', `/users/${id}`, { email: boss.user.email })).status, 409);
    assert.equal((await send('PATCH', `/users/${id}`, { role: 'master' })).status, 400);
    assert.equal((await send('PATCH', `/users/${id}`, { name: 'x' }, staff.token)).status, 403);
  });

  await t.test('a blocked account is logged out and cannot log in', async () => {
    const person = await account();
    assert.equal((await send('PATCH', `/users/${person.user.id}/block`, { blocked: true })).data.blocked, true);
    assert.equal((await call('GET', '/auth/me', { token: person.token })).status, 401);
    // A second server, because the first one has used up its logins for this minute.
    const other = spawn(process.execPath, ['dist/main.js'], { cwd: root, env: { ...env, PORT: '4098' } });
    try {
      await new Promise((resolve) => other.stdout.on('data', (chunk) => String(chunk).includes('API ready') && resolve()));
      const response = await fetch('http://localhost:4098/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: person.user.email, password: 'password-123' }),
      });
      assert.equal((await response.json()).code, 'blocked');
    } finally {
      other.kill();
    }
  });

  await t.test('delete, but never yourself or someone with a shop', async () => {
    assert.equal((await send('DELETE', `/users/${id}`)).status, 204);
    assert.equal((await send('DELETE', `/users/${id}`)).status, 404);
    assert.equal((await send('DELETE', `/users/${boss.user.id}`)).status, 400);
    const [owner] = await db.query("SELECT user_id AS id FROM shop_applications WHERE status = 'approved' LIMIT 1");
    assert.equal((await send('DELETE', `/users/${owner.id}`)).status, 409);
  });
});

test('Google sign-in', async (t) => {
  const { signInWithGoogle } = require('../dist/auth');
  const profile = (email, fields = {}) => ({ id: randomUUID(), email, name: 'Sok', authoritative: true, ...fields });

  await t.test('a token that Google did not sign is refused', async () => {
    assert.equal((await ok('GET', '/auth/google')).clientId, env.GOOGLE_CLIENT_ID);
    assert.equal((await call('POST', '/auth/google', { body: { credential: 'not-a-token' } })).status, 401);
  });

  await t.test('a new person gets one account, without a usable password', async () => {
    const google = profile(`new-${randomUUID()}@gmail.com`);
    const id = await signInWithGoogle(db, google);
    assert.equal(await signInWithGoogle(db, google), id);
    const body = { email: google.email, password: 'password-123' };
    assert.equal((await call('POST', '/auth/login', { body })).status, 401);
  });

  await t.test('linking a password account ends the old password and sessions', async () => {
    const old = await account();
    const id = await signInWithGoogle(db, profile(old.user.email));
    assert.equal(id, old.user.id);
    assert.equal((await call('GET', '/auth/me', { token: old.token })).status, 401);
    const body = { email: old.user.email, password: 'password-123' };
    assert.equal((await call('POST', '/auth/login', { body })).status, 401);
  });

  await t.test('admins and addresses Google does not run are never linked', async () => {
    await assert.rejects(signInWithGoogle(db, profile(env.ADMIN_EMAIL)), /already has an account/);
    const other = await account();
    await assert.rejects(signInWithGoogle(db, profile(other.user.email, { authoritative: false })), /already has an account/);
    await login(env.ADMIN_EMAIL, env.ADMIN_PASSWORD);
  });
});
