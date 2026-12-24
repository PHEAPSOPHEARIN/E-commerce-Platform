// One-time setup: creates the database and tables, the admin account and sample data.
// Safe to run again: it never overwrites existing data.
import 'reflect-metadata';
import 'dotenv/config';
import * as bcrypt from 'bcryptjs';
import { DataSource, DataSourceOptions } from 'typeorm';
import { databaseOptions, refuseOldLayout } from './database';
import { Role, RoleUser, User } from './entities';
import { seed } from './seed';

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
  await refuseOldLayout();
  const db = await new DataSource({ ...databaseOptions(), synchronize: true }).initialize();
  try {
    if (await seed(db, email, password)) console.log('Added the sample data');

    // If ADMIN_EMAIL changed after the first run, create that admin too.
    if (!(await db.manager.existsBy(User, { email }))) {
      const user = await db.manager.save(
        db.manager.create(User, {
          email,
          firstName: 'Admin',
          passwordHash: await bcrypt.hash(password, 12),
          isVerified: true,
        }),
      );
      const role = await db.manager.findOneByOrFail(Role, { name: 'admin' });
      await db.manager.insert(RoleUser, { userId: user.id, roleId: role.id });
      console.log(`Created admin account ${email}`);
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
