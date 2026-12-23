import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthController, AuthGuard } from './auth';
import { CartController } from './cart';
import { databaseOptions } from './database';
import { CartItem, Product, User } from './entities';
import { OrdersController } from './orders';
import { ProductsController } from './products';
import { UsersController } from './users';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({ useFactory: () => databaseOptions() }),
    TypeOrmModule.forFeature([User, Product, CartItem]),
    ThrottlerModule.forRoot([{ limit: 100, ttl: 60_000 }]),
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const secret = config.get<string>('JWT_SECRET');
        if (!secret || secret.length < 32) {
          throw new Error('JWT_SECRET in .env must be at least 32 characters');
        }
        return { secret, signOptions: { expiresIn: config.get('JWT_EXPIRES_IN') ?? '7d' } };
      },
    }),
  ],
  controllers: [
    AuthController,
    ProductsController,
    CartController,
    OrdersController,
    UsersController,
  ],
  providers: [AuthGuard],
})
export class AppModule {}
