import { DataSourceOptions } from 'typeorm';
import { CartItem, Order, OrderItem, Product, User } from './entities';

export function databaseOptions(env: NodeJS.ProcessEnv = process.env): DataSourceOptions {
  const type = env.DB_TYPE === 'mysql' ? 'mysql' : 'postgres';
  return {
    type,
    host: env.DB_HOST ?? 'localhost',
    port: Number(env.DB_PORT ?? (type === 'mysql' ? 3306 : 5432)),
    username: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME ?? 'ecommerce',
    entities: [User, Product, CartItem, Order, OrderItem],
    synchronize: env.DB_SYNC === 'true',
  };
}
