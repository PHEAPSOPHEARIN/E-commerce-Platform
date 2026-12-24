// One-time setup: creates the database and tables, the admin account and sample products.
// Safe to run again: it never overwrites existing data.
import 'reflect-metadata';
import 'dotenv/config';
import * as bcrypt from 'bcryptjs';
import { DataSource } from 'typeorm';
import { databaseOptions, refuseOldLayout } from './database';
import { ShopApplication, User } from './entities';
import { seed } from './seed';

async function createDatabaseIfMissing() {
  const options = databaseOptions();
  const name = options.database;
  if (!/^\w+$/.test(name)) throw new Error('DB_NAME may only contain letters, numbers and _');

  const server = new DataSource({ ...options, database: 'postgres', entities: [], synchronize: false });
  await server.initialize();
  try {
    const found = await server.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (!found.length) await server.query(`CREATE DATABASE "${name}" ENCODING 'UTF8' TEMPLATE template0`);
  } finally {
    await server.destroy();
  }
}

async function setup() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password || password.length < 8) {
    throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (8+ characters) in .env');
  }

  await createDatabaseIfMissing();
  await refuseOldLayout();
  const db = await new DataSource({ ...databaseOptions(), synchronize: true }).initialize();
  try {
    if (!(await db.manager.existsBy(User, [{ email }, { role: 'master' }]))) {
      const passwordHash = await bcrypt.hash(password, 12);
      await db.manager.insert(User, { email, name: 'Admin', role: 'master', passwordHash });
      console.log(`Created master account ${email}`);
    }
    // Databases made before there were four roles.
    if (!(await db.manager.existsBy(User, { role: 'master' }))) {
      const { affected } = await db.manager.update(User, { email, role: 'admin' }, { role: 'master' });
      if (affected) console.log(`${email} is now the master`);
    }
    for (const { userId } of await db.manager.findBy(ShopApplication, { status: 'approved' })) {
      await db.manager.update(User, { id: userId, role: 'customer' }, { role: 'shop' });
    }
    if (await seed(db)) console.log('Added sample products');
    console.log('Setup finished');
  } finally {
    await db.destroy();
  }
}

setup().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
