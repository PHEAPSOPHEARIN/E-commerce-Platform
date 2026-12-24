import { DataSource, DataSourceOptions, DefaultNamingStrategy } from 'typeorm';
import { ENTITIES } from './entities';

/** Code says `firstName`, the database says `first_name`. */
class SnakeNaming extends DefaultNamingStrategy {
  columnName(property: string, custom: string | undefined) {
    return custom || property.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
  }
}

export function databaseOptions(env: NodeJS.ProcessEnv = process.env): DataSourceOptions {
  const type = env.DB_TYPE === 'mysql' ? 'mysql' : 'postgres';
  return {
    type,
    host: env.DB_HOST ?? 'localhost',
    port: Number(env.DB_PORT ?? (type === 'mysql' ? 3306 : 5432)),
    username: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME ?? 'shopkh',
    entities: ENTITIES,
    namingStrategy: new SnakeNaming(),
    synchronize: env.DB_SYNC === 'true',
  };
}

/**
 * Stops the app before it syncs over a database with the earlier table layout,
 * which would delete columns and the data in them.
 */
export async function refuseOldLayout(options = databaseOptions()) {
  const db = await new DataSource({ ...options, entities: [], synchronize: false }).initialize();
  try {
    const schema = options.type === 'mysql' ? 'DATABASE()' : 'current_schema()';
    const old = await db.query(
      `SELECT 1 FROM information_schema.columns WHERE table_schema = ${schema} AND table_name = 'users' AND column_name = 'passwordHash'`,
    );
    if (old.length) {
      throw new Error(
        `Database "${String(options.database)}" uses the old table layout. Set DB_NAME=shopkh in .env and run "npm run setup". The old data is left as it is.`,
      );
    }
  } finally {
    await db.destroy();
  }
}
