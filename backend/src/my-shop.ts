// What the owner of an approved shop does: the payment QR, products and orders.
import { createReadStream, existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import {
  Body,
  CanActivate,
  Controller,
  createParamDecorator,
  Delete,
  ExecutionContext,
  Get,
  HttpCode,
  HttpException,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { InjectDataSource } from '@nestjs/typeorm';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { DataSource, In } from 'typeorm';
import { AuthGuard, CurrentUser } from './auth';
import { Order, Payment, Product, ProductStatus, ShopApplication, User } from './entities';
import { IMAGES, MAX_IMAGE_BYTES, qrDirectory, qrUrl, saveImage } from './images';
import { describe, setOrderStatus, StatusDto } from './orders';
import { PageQuery, skipTake, toPage } from './pagination';
import {
  createProduct,
  findProduct,
  ProductDto,
  ProductPhoto,
  ProductQuery,
  saveProductPhoto,
  searchProducts,
  UpdateProductDto,
  updateProduct,
} from './products';
import { approveSlip, rejectSlip, slipLink } from './slip-payments';

const problem = (status: number, code: string, message: string) =>
  new HttpException({ statusCode: status, code, message }, status);

/** Lets only the owner of an approved shop through, and remembers the shop. */
@Injectable()
export class ShopGuard implements CanActivate {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    request.shop = await this.db.manager.findOneBy(ShopApplication, { userId: request.user.id, status: 'approved' });
    if (!request.shop) throw problem(403, 'no_shop', 'You do not have an approved shop');
    return true;
  }
}

const CurrentShop = createParamDecorator(
  (_: unknown, context: ExecutionContext): ShopApplication => context.switchToHttp().getRequest().shop,
);

const view = ({ id, shopName, qrKey }: ShopApplication) => ({ id, shopName, qrUrl: qrUrl(qrKey) });

/** Customers cannot pay a shop without a QR code, so nothing may be sold before it has one. */
function checkCanSell(shop: ShopApplication, status?: ProductStatus) {
  if (status === 'active' && !shop.qrKey) throw problem(409, 'qr_required', 'Upload your payment QR code first');
}

// Both are optional here so that an empty one gets its own error code.
class ApproveDto {
  @IsOptional() @IsString() @MaxLength(100)
  bankReference?: string;
}

class RejectDto {
  @IsOptional() @IsString() @MaxLength(500)
  reason?: string;
}

/** Every route works only on the caller's own shop. */
@Controller('my-shop')
@UseGuards(AuthGuard, ShopGuard)
export class MyShopController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  @Get()
  get(@CurrentShop() shop: ShopApplication) {
    return view(shop);
  }

  /** The photo goes in the form field `qr`. */
  @Post('qr')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('qr', { limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 0 } }))
  async uploadQr(@CurrentShop() shop: ShopApplication, @UploadedFile() file?: { buffer: Buffer }) {
    if (!file) throw problem(400, 'invalid_image', 'Send a JPG, PNG or WebP photo');
    const qrKey = await saveImage(qrDirectory(), file.buffer);
    await this.db.manager.update(ShopApplication, shop.id, { qrKey });
    return view({ ...shop, qrKey });
  }

  @Post('images')
  @ProductPhoto()
  uploadPhoto(@UploadedFile() file?: { buffer: Buffer }) {
    return saveProductPhoto(file);
  }

  @Get('products')
  products(@CurrentShop() shop: ShopApplication, @Query() query: ProductQuery) {
    return searchProducts(this.db, query, { activeOnly: false, shopId: shop.id });
  }

  @Post('products')
  createProduct(@CurrentShop() shop: ShopApplication, @Body() dto: ProductDto) {
    checkCanSell(shop, dto.status);
    return createProduct(this.db, dto, shop.id);
  }

  @Patch('products/:id')
  async updateProduct(@CurrentShop() shop: ShopApplication, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateProductDto) {
    const product = await findProduct(this.db, id, shop.id);
    checkCanSell(shop, dto.status);
    return updateProduct(this.db, product, dto);
  }

  @Delete('products/:id')
  @HttpCode(204)
  async archiveProduct(@CurrentShop() shop: ShopApplication, @Param('id', ParseUUIDPipe) id: string) {
    await findProduct(this.db, id, shop.id);
    await this.db.manager.update(Product, id, { status: 'archived' });
  }

  /** Newest first, each with the slip that is waiting for an answer. */
  @Get('orders')
  async orders(@CurrentShop() shop: ShopApplication, @Query() query: PageQuery) {
    const [orders, total] = await this.db.manager.findAndCount(Order, {
      where: { shopId: shop.id },
      relations: { items: true },
      order: { createdAt: 'DESC', id: 'ASC' },
      ...skipTake(query),
    });
    const waiting = await this.db.manager.findBy(Payment, { orderId: In(orders.map((o) => o.id)), status: 'submitted' });
    const items = orders.map((order) => {
      const slip = waiting.find((payment) => payment.orderId === order.id);
      return { ...describe(order), slip: slip ? { id: slip.id, url: slipLink(slip.id) } : null };
    });
    return toPage([items, total], query);
  }

  @Patch('orders/:id/status')
  setStatus(@CurrentShop() shop: ShopApplication, @Param('id', ParseUUIDPipe) id: string, @Body() dto: StatusDto) {
    return setOrderStatus(this.db, id, dto.status, shop.id);
  }

  @Post('payments/:id/approve')
  @HttpCode(204)
  async approve(
    @CurrentUser() user: User,
    @CurrentShop() shop: ShopApplication,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApproveDto,
  ) {
    await approveSlip(this.db, { paymentId: id, adminId: user.id, shopId: shop.id, bankReference: dto.bankReference ?? '' });
  }

  @Post('payments/:id/reject')
  @HttpCode(204)
  async reject(
    @CurrentUser() user: User,
    @CurrentShop() shop: ShopApplication,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectDto,
  ) {
    await rejectSlip(this.db, { paymentId: id, adminId: user.id, shopId: shop.id, reason: dto.reason ?? '' });
  }
}

/** QR codes are shown to whoever is paying, so no login is needed. */
@Controller('shop-qr')
export class ShopQrController {
  @Get(':file')
  show(@Param('file') file: string) {
    // Only names that saveImage makes, so nothing else on the disk can be asked for.
    const path = /^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(file) ? join(qrDirectory(), file) : null;
    if (!path || !existsSync(path)) throw new NotFoundException('QR code not found');
    return new StreamableFile(createReadStream(path), { type: IMAGES.find((kind) => kind.ext === extname(file))!.type });
  }
}
