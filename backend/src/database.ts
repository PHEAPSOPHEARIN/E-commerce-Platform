import { DataSource, DataSourceOptions, DefaultNamingStrategy } from 'typeorm';
import { ENTITIES } from './entities';

/** Code says `createdAt`, the database says `created_at`. */
class SnakeNaming extends DefaultNamingStrategy {
  columnName(property: string, custom: string | undefined) {
    return custom || property.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
  }
}

export function databaseOptions(env: NodeJS.ProcessEnv = process.env) {
  return {
    type: 'postgres' as const,
    host: env.DB_HOST ?? 'localhost',
    port: Number(env.DB_PORT ?? 5432),
    username: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME ?? 'shop',
    entities: ENTITIES,
    namingStrategy: new SnakeNaming(),
    synchronize: env.DB_SYNC === 'true',
    // gen_random_uuid() is built into PostgreSQL 13 and later.
    uuidExtension: 'pgcrypto' as const,
    installExtensions: false,
  } satisfies DataSourceOptions;
}

/**
 * Stops the app before it syncs over a database with an earlier table layout,
 * which would delete columns and the data in them.
 */
export async function refuseOldLayout(options = databaseOptions()) {
  const db = await new DataSource({ ...options, entities: [], synchronize: false }).initialize();
  try {
    const old = await db.query(
      `SELECT 1 FROM information_schema.columns
       WHERE table_schema = current_schema() AND table_name = 'users'
         AND column_name IN ('passwordHash', 'first_name')`,
    );
    if (old.length) {
      throw new Error(
        `Database "${options.database}" uses an earlier table layout. Set DB_NAME=shop in .env and run "npm run setup". The old data is left as it is.`,
      );
    }
  } finally {
    await db.destroy();
  }
}
