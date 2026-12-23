// One-time setup: creates the database and tables, the admin account and sample products.
// Safe to run again: it never overwrites existing data.
import 'reflect-metadata';
import 'dotenv/config';
import * as bcrypt from 'bcryptjs';
import { DataSource, DataSourceOptions } from 'typeorm';
import { databaseOptions } from './database';
import { Product, User } from './entities';

const SAMPLES = [
  ['Wireless Headphones', 'Over-ear headphones with 30 hours of battery.', 'Electronics', 4999, 25],
  ['Smart Watch', 'Tracks steps, sleep and heart rate.', 'Electronics', 7900, 15],
  ['Cotton T-Shirt', 'Soft everyday T-shirt.', 'Clothing', 800, 100],
  ['Running Shoes', 'Light shoes with a cushioned sole.', 'Clothing', 3500, 40],
  ['Coffee Beans 500g', 'Medium roast whole beans.', 'Grocery', 950, 60],
  ['Water Bottle', 'Steel bottle that keeps drinks cold.', 'Home', 1200, 80],
] as const;

async function createDatabaseIfMissing() {
  const options = databaseOptions() as DataSourceOptions & { database: string };
  const name = options.database;
  if (!/^\w+$/.test(name)) throw new Error('DB_NAME may only contain letters, numbers and _');

  const server = new DataSource({
    ...options,
    database: options.type === 'mysql' ? undefined : 'postgres',
    entities: [],
    synchronize: false,
  } as DataSourceOptions);
  await server.initialize();
  try {
    if (options.type === 'mysql') {
      await server.query(`CREATE DATABASE IF NOT EXISTS \`${name}\` CHARACTER SET utf8mb4`);
    } else {
      const found = await server.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
      if (!found.length) await server.query(`CREATE DATABASE "${name}" ENCODING 'UTF8' TEMPLATE template0`);
    }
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
  const db = await new DataSource({ ...databaseOptions(), synchronize: true }).initialize();
  try {
    const users = db.getRepository(User);
    if (!(await users.existsBy({ email }))) {
      await users.save({
        email,
        name: 'Admin',
        role: 'admin',
        passwordHash: await bcrypt.hash(password, 12),
      });
      console.log(`Created admin account ${email}`);
    }

    const products = db.getRepository(Product);
    if (!(await products.count({ withDeleted: true }))) {
      await products.save(
        SAMPLES.map(([name, description, category, priceCents, stock]) => ({
          name,
          description,
          category,
          priceCents,
          stock,
          imageUrl: null,
        })),
      );
      console.log(`Added ${SAMPLES.length} sample products`);
    }
    console.log('Setup finished');
  } finally {
    await db.destroy();
  }
}

setup().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
