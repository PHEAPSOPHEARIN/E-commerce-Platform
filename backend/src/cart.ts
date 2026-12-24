import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Put,
  UseGuards,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { IsInt, IsUUID, Max, Min } from 'class-validator';
import { DataSource } from 'typeorm';
import { CurrentUser, OptionalAuthGuard } from './auth';
import { MAX_QUANTITY } from './cart-store';
import { Cart, CartItem, ProductVariant, User } from './entities';
import { hashToken, newToken } from './input';
import { firstImage } from './products';

export const shippingFeeCents = () => Math.round(Number(process.env.SHIPPING_FEE || 0) * 100);

class CartItemDto {
  @IsUUID()
  variantId: string;

  @IsInt()
  @Min(1)
  @Max(MAX_QUANTITY)
  quantity: number;
}

/**
 * Works for customers and for guests. A guest gets `cartToken` when the first
 * item is added and sends it back in the X-Cart-Token header.
 */
@Controller('cart')
@UseGuards(OptionalAuthGuard)
export class CartController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  @Get()
  async get(@CurrentUser() user?: User, @Headers('x-cart-token') token?: string) {
    return this.view(await this.find(user, token));
  }

  /** Sets the quantity of one variant (adds it if it is not in the cart yet). */
  @Put('items')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  async setItem(
    @Body() dto: CartItemDto,
    @CurrentUser() user?: User,
    @Headers('x-cart-token') token?: string,
  ) {
    const variant = await this.db.manager.findOne(ProductVariant, {
      where: { id: dto.variantId, product: { status: 'active' } },
    });
    if (!variant) throw new NotFoundException('Product not found');
    if (dto.quantity > variant.stock) throw new BadRequestException(`Only ${variant.stock} left in stock`);

    let cart = await this.find(user, token);
    let created: string | undefined;
    if (!cart) {
      if (user) {
        await this.db.createQueryBuilder().insert().into(Cart).values({ userId: user.id }).orIgnore().execute();
      } else {
        created = newToken();
        await this.db.manager.insert(Cart, { tokenHash: hashToken(created) });
      }
      cart = (await this.find(user, created))!;
    }
    await this.db.manager.upsert(CartItem, { cartId: cart.id, variantId: variant.id, quantity: dto.quantity }, [
      'cartId',
      'variantId',
    ]);
    return { ...(await this.view(cart)), ...(created && { cartToken: created }) };
  }

  @Delete('items/:variantId')
  async removeItem(
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @CurrentUser() user?: User,
    @Headers('x-cart-token') token?: string,
  ) {
    const cart = await this.find(user, token);
    if (cart) await this.db.manager.delete(CartItem, { cartId: cart.id, variantId });
    return this.view(cart);
  }

  /** A logged-in customer always uses their own cart. */
  private async find(user?: User, token?: string) {
    if (user) return this.db.manager.findOneBy(Cart, { userId: user.id });
    return token ? this.db.manager.findOneBy(Cart, { tokenHash: hashToken(token) }) : null;
  }

  private async view(cart: Cart | null) {
    const rows = cart
      ? await this.db.manager.find(CartItem, {
          where: { cartId: cart.id },
          relations: { variant: { product: { images: true, shop: true } } },
        })
      : [];
    const items = rows
      .filter((row) => row.variant.product.status === 'active')
      .sort((a, b) => a.variant.product.name.localeCompare(b.variant.product.name) || a.variant.sku.localeCompare(b.variant.sku))
      .map(({ variantId, quantity, variant }) => ({
        variantId,
        quantity,
        productId: variant.productId,
        shopName: variant.product.shop?.shopName ?? null,
        name: variant.product.name,
        options: variant.options,
        priceCents: variant.priceCents,
        stock: variant.stock,
        imageUrl: firstImage(variant.product.images),
      }));
    const subtotalCents = items.reduce((sum, item) => sum + item.quantity * item.priceCents, 0);
    // Each shop sends its own parcel.
    const shops = new Set(rows.filter((row) => row.variant.product.status === 'active').map((row) => row.variant.product.shopId));
    const shippingCents = shops.size * shippingFeeCents();
    return { items, subtotalCents, shippingCents, totalCents: subtotalCents + shippingCents };
  }
}
