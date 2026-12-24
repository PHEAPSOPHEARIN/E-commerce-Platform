import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthController, AuthGuard, OptionalAuthGuard } from './auth';
import { CartController } from './cart';
import { CategoriesController } from './categories';
import { MyShopController, ShopGuard, ShopQrController } from './my-shop';
import { databaseOptions } from './database';
import { AddressesController, OrdersController } from './orders';
import { PaymentsController } from './payments';
import { ProductsController } from './products';
import { AdminShopApplicationsController, ShopApplicationsController } from './shop-applications';
import { AdminPaymentsController, ExpiredOrdersJob, OrderPaymentController, SlipsController } from './slip-payments';
import { UsersController } from './users';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({ useFactory: () => databaseOptions() }),
    ThrottlerModule.forRoot([{ limit: 100, ttl: 60_000 }]),
  ],
  controllers: [
    AuthController,
    UsersController,
    AddressesController,
    CategoriesController,
    ProductsController,
    CartController,
    OrdersController,
    PaymentsController,
    // After OrdersController, whose /orders/mine must win over /orders/:number.
    OrderPaymentController,
    AdminPaymentsController,
    SlipsController,
    ShopApplicationsController,
    AdminShopApplicationsController,
    MyShopController,
    ShopQrController,
  ],
  providers: [AuthGuard, OptionalAuthGuard, ShopGuard, ExpiredOrdersJob],
})
export class AppModule {}
