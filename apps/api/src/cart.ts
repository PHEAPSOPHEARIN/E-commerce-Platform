import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Put,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsInt, Max, Min } from 'class-validator';
import { Repository } from 'typeorm';
import { CurrentUser, LoggedIn } from './auth';
import { CartItem, Product, User } from './entities';

class CartItemDto {
  @IsInt()
  productId: number;

  @IsInt()
  @Min(1)
  @Max(1000)
  quantity: number;
}

@Controller('cart')
@LoggedIn()
export class CartController {
  constructor(
    @InjectRepository(CartItem) private readonly cart: Repository<CartItem>,
    @InjectRepository(Product) private readonly products: Repository<Product>,
  ) {}

  @Get()
  async get(@CurrentUser() user: User) {
    const rows = await this.cart.find({
      where: { userId: user.id },
      relations: { product: true },
      order: { productId: 'ASC' },
    });
    // Deleted products come back without a `product`, so drop them.
    const items = rows
      .filter((row) => row.product)
      .map(({ productId, quantity, product }) => ({ productId, quantity, product }));
    const totalCents = items.reduce((sum, item) => sum + item.quantity * item.product.priceCents, 0);
    return { items, totalCents };
  }

  /** Sets the quantity of one product (adds it if it is not in the cart yet). */
  @Put('items')
  async setItem(@CurrentUser() user: User, @Body() dto: CartItemDto) {
    const product = await this.products.findOneBy({ id: dto.productId });
    if (!product) throw new NotFoundException('Product not found');
    if (dto.quantity > product.stock) {
      throw new BadRequestException(`Only ${product.stock} left in stock`);
    }
    await this.cart.upsert(
      { userId: user.id, productId: product.id, quantity: dto.quantity },
      ['userId', 'productId'],
    );
    return this.get(user);
  }

  @Delete('items/:productId')
  async removeItem(@CurrentUser() user: User, @Param('productId', ParseIntPipe) productId: number) {
    await this.cart.delete({ userId: user.id, productId });
    return this.get(user);
  }
}
