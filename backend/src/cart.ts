import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Put,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { IsInt, Max, Min } from 'class-validator';
import { DataSource } from 'typeorm';
import { Principal } from './access';
import { CurrentUser, LoggedIn } from './auth';
import { CartItem, Product } from './entities';
import { IdPipe, MAX_ID } from './input';
import { PRODUCT_RELATIONS, publicProducts, unitPrice } from './pricing';

class CartItemDto {
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  productId: number;

  @IsInt()
  @Min(1)
  @Max(1000)
  quantity: number;
}

@Controller('cart')
@LoggedIn()
export class CartController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  @Get()
  async get(@CurrentUser() user: Principal) {
    const rows = await this.db.manager.find(CartItem, {
      where: { userId: user.id },
      relations: { product: PRODUCT_RELATIONS },
      order: { productId: 'ASC' },
    });
    // Deleted products come back without a `product`, so drop them.
    const found = rows.filter((row) => row.product?.status === 'active');
    const priced = await publicProducts(this.db.manager, found.map((row) => row.product));
    const items = found.map(({ productId, quantity }, i) => ({ productId, quantity, product: priced[i] }));
    const totalCents = items.reduce((sum, item) => sum + item.quantity * unitPrice(item.product), 0);
    return { items, totalCents };
  }

  /** Sets the quantity of one product (adds it if it is not in the cart yet). */
  @Put('items')
  async setItem(@CurrentUser() user: Principal, @Body() dto: CartItemDto) {
    const product = await this.db.manager.findOneBy(Product, { id: dto.productId, status: 'active' });
    if (!product) throw new NotFoundException('Product not found');
    if (dto.quantity > product.stockQty) {
      throw new BadRequestException(`Only ${product.stockQty} left in stock`);
    }
    await this.db.manager.upsert(
      CartItem,
      { userId: user.id, productId: product.id, quantity: dto.quantity },
      ['userId', 'productId'],
    );
    return this.get(user);
  }

  @Delete('items/:productId')
  async removeItem(@CurrentUser() user: Principal, @Param('productId', IdPipe) productId: number) {
    await this.db.manager.delete(CartItem, { userId: user.id, productId });
    return this.get(user);
  }
}
