import { existsSync } from 'node:fs';
import { join, normalize, sep } from 'node:path';
import {
  applyDecorators,
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { PartialType } from '@nestjs/mapped-types';
import { InjectDataSource } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Brackets, DataSource, EntityManager, In } from 'typeorm';
import { AdminOnly } from './auth';
import { withChildren } from './categories';
import { Category, OrderItem, Product, PRODUCT_STATUSES, ProductImage, ProductStatus, ProductVariant } from './entities';
import { MAX_IMAGE_BYTES, saveImage } from './images';
import { isDuplicate, Trim, uniqueSlug } from './input';
import { PageQuery, skipTake, toPage } from './pagination';

export const PUBLIC_DIR = join(__dirname, '..', 'public');

/**
 * An image as a full web address. A path such as /img/buds.jpg only counts if the
 * file is really in `backend/public`, so apps never show a broken image.
 */
export function imageSrc(url: string): string | null {
  if (/^https?:\/\//i.test(url)) return url;
  const file = normalize(join(PUBLIC_DIR, url));
  if (!file.startsWith(PUBLIC_DIR + sep) || !existsSync(file)) return null;
  const host = process.env.PUBLIC_URL || `http://localhost:${process.env.PORT ?? 4000}`;
  return host.replace(/\/$/, '') + url;
}

export const firstImage = (images: ProductImage[] = []) =>
  [...images].sort((a, b) => a.position - b.position).map((image) => imageSrc(image.url)).find(Boolean) ?? null;

const RELATIONS = { category: true, images: true, variants: true, shop: true } as const;

/** What the apps see. `priceCents` is the cheapest variant and `stock` the total. */
function describe(product: Product) {
  const variants = [...product.variants].sort((a, b) => a.sku.localeCompare(b.sku));
  const prices = variants.map((variant) => variant.priceCents);
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    description: product.description,
    categoryId: product.categoryId,
    category: product.category.name,
    shopName: product.shop?.shopName ?? null,
    status: product.status,
    priceCents: prices.length ? Math.min(...prices) : 0,
    maxPriceCents: prices.length ? Math.max(...prices) : 0,
    stock: variants.reduce((sum, variant) => sum + variant.stock, 0),
    imageUrl: firstImage(product.images),
    images: [...product.images]
      .sort((a, b) => a.position - b.position)
      .map(({ url, altText }) => ({ url, src: imageSrc(url), altText })),
    variants: variants.map(({ id, sku, options, priceCents, stock }) => ({ id, sku, options, priceCents, stock })),
    createdAt: product.createdAt,
  };
}

class VariantDto {
  /** Present for a variant that already exists. */
  @IsOptional()
  @IsUUID()
  id?: string;

  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  sku: string;

  @IsObject()
  options: Record<string, unknown>;

  @IsInt()
  @Min(0)
  @Max(100_000_000)
  priceCents: number;

  @IsInt()
  @Min(0)
  @Max(1_000_000)
  stock: number;
}

export class ProductDto {
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name: string;

  @IsString()
  @MaxLength(5000)
  description: string;

  @IsUUID()
  categoryId: string;

  @IsIn(PRODUCT_STATUSES)
  status: ProductStatus;

  /** Web addresses or /img/... paths, in display order. */
  @IsArray()
  @ArrayMaxSize(10)
  @MaxLength(1000, { each: true })
  @Matches(/^(https?:\/\/|\/img\/)\S+$/, { each: true, message: 'Each image must start with http://, https:// or /img/' })
  images: string[];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => VariantDto)
  variants: VariantDto[];
}

export class UpdateProductDto extends PartialType(ProductDto, { skipNullProperties: false }) {}

/** `{"size":"M"}`: short names with short text values. */
function cleanOptions(options: Record<string, unknown>) {
  const entries = Object.entries(options).map(([key, value]) => {
    const name = key.trim();
    const text = typeof value === 'string' ? value.trim() : '';
    if (!name || !text || name.length > 50 || text.length > 100) {
      throw new BadRequestException('Each option needs a name and a text value');
    }
    return [name, text];
  });
  if (entries.length > 10) throw new BadRequestException('Too many options');
  return Object.fromEntries(entries) as Record<string, string>;
}

/** Makes the product's variants match the list. */
async function saveVariants(db: EntityManager, productId: string, variants: VariantDto[]) {
  const old = await db.findBy(ProductVariant, { productId });
  const kept = new Set(variants.map((variant) => variant.id).filter(Boolean));
  if ([...kept].some((id) => !old.some((variant) => variant.id === id))) {
    throw new BadRequestException('A variant does not belong to this product');
  }

  const removed = old.filter((variant) => !kept.has(variant.id)).map((variant) => variant.id);
  if (removed.length) {
    if (await db.existsBy(OrderItem, { variantId: In(removed) })) {
      throw new ConflictException('An ordered variant cannot be removed. Set its stock to 0 instead.');
    }
    await db.delete(ProductVariant, removed);
  }

  for (const { id, sku, options, priceCents, stock } of variants) {
    const values = { productId, sku, options: cleanOptions(options), priceCents, stock };
    try {
      if (id) await db.update(ProductVariant, id, values);
      else await db.insert(ProductVariant, values);
    } catch (error) {
      if (isDuplicate(error)) throw new ConflictException(`SKU ${sku} already exists`);
      throw error;
    }
  }
}

async function saveImages(db: EntityManager, productId: string, urls: string[], altText: string) {
  await db.delete(ProductImage, { productId });
  if (urls.length) {
    await db.insert(ProductImage, urls.map((url, position) => ({ productId, url, altText, position })));
  }
}

export class ProductQuery extends PageQuery {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  /** A category slug. Includes its sub-categories. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  category?: string;
}

/** Takes one photo from the form field `image`. */
export const ProductPhoto = () =>
  applyDecorators(
    UseGuards(ThrottlerGuard),
    Throttle({ default: { limit: 60, ttl: 60_000 } }),
    UseInterceptors(FileInterceptor('image', { limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 0 } })),
  );

/** Saves it under backend/public and returns the path to put in a product's images. */
export async function saveProductPhoto(file?: { buffer: Buffer }) {
  if (!file) throw new BadRequestException('Send a JPG, PNG or WebP photo');
  return { url: `/img/uploads/${await saveImage(join(PUBLIC_DIR, 'img', 'uploads'), file.buffer)}` };
}

async function checkCategory(db: DataSource, id: string) {
  if (!(await db.manager.existsBy(Category, { id }))) throw new BadRequestException('Unknown category');
}

/** `shopId` limits the search to one shop's products. */
export async function findProduct(db: DataSource, id: string, shopId?: string) {
  const product = await db.manager.findOne(Product, { where: { id, ...(shopId && { shopId }) }, relations: RELATIONS });
  if (!product) throw new NotFoundException('Product not found');
  return product;
}

export async function createProduct(db: DataSource, dto: ProductDto, shopId: string | null) {
  await checkCategory(db, dto.categoryId);
  const id = await db.transaction(async (tx) => {
    const { id } = await tx.save(
      tx.create(Product, {
        shopId,
        categoryId: dto.categoryId,
        name: dto.name,
        slug: await uniqueSlug(tx, Product, dto.name),
        description: dto.description,
        status: dto.status,
      }),
    );
    await saveVariants(tx, id, dto.variants);
    await saveImages(tx, id, dto.images, dto.name);
    return id;
  });
  return describe(await findProduct(db, id));
}

export async function updateProduct(db: DataSource, product: Product, dto: UpdateProductDto) {
  const { id } = product;
  if (dto.categoryId !== undefined) await checkCategory(db, dto.categoryId);
  await db.transaction(async (tx) => {
    const { name, description, categoryId, status } = dto;
    const changes = Object.fromEntries(
      Object.entries({ name, description, categoryId, status }).filter(([, value]) => value !== undefined),
    );
    if (Object.keys(changes).length) await tx.update(Product, id, changes);
    if (dto.variants !== undefined) await saveVariants(tx, id, dto.variants);
    if (dto.images !== undefined) await saveImages(tx, id, dto.images, name ?? product.name);
  });
  return describe(await findProduct(db, id));
}

export async function searchProducts(
  db: DataSource,
  query: ProductQuery,
  { activeOnly, shopId }: { activeOnly: boolean; shopId?: string },
) {
  const builder = db
    .getRepository(Product)
    .createQueryBuilder('product')
    .leftJoinAndSelect('product.category', 'category')
    .leftJoinAndSelect('product.shop', 'shop')
    .leftJoinAndSelect('product.images', 'image')
    .leftJoinAndSelect('product.variants', 'variant')
    .orderBy('product.createdAt', 'DESC')
    .addOrderBy('product.id', 'ASC');
  if (activeOnly) builder.andWhere("product.status = 'active'");
  if (shopId) builder.andWhere('product.shopId = :shopId', { shopId });
  if (query.category) {
    const categories = await db.manager.find(Category);
    const root = categories.find((category) => category.slug === query.category);
    // No such category: match nothing.
    if (!root) return toPage([[], 0], query);
    builder.andWhere('product.categoryId IN (:...ids)', { ids: [...withChildren(categories, root.id)] });
  }
  if (query.search) {
    const term = `%${query.search.toLowerCase().replace(/[!%_]/g, '!$&')}%`;
    builder.andWhere(
      new Brackets((where) =>
        where
          .where("LOWER(product.name) LIKE :term ESCAPE '!'", { term })
          .orWhere("LOWER(product.description) LIKE :term ESCAPE '!'", { term }),
      ),
    );
  }
  const { skip, take } = skipTake(query);
  const [items, total] = await builder.skip(skip).take(take).getManyAndCount();
  return toPage([items.map(describe), total], query);
}

@Controller('products')
export class ProductsController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  /** The shop: active products only. */
  @Get()
  async list(@Query() query: ProductQuery) {
    return searchProducts(this.db, query, { activeOnly: true });
  }

  /** The dashboard: drafts and archived products too. */
  @Get('all')
  @AdminOnly()
  async all(@Query() query: ProductQuery) {
    return searchProducts(this.db, query, { activeOnly: false });
  }

  @Get(':id')
  async get(@Param('id', ParseUUIDPipe) id: string) {
    const product = await findProduct(this.db, id);
    if (product.status !== 'active') throw new NotFoundException('Product not found');
    return describe(product);
  }

  @Post('images')
  @AdminOnly()
  @ProductPhoto()
  upload(@UploadedFile() file?: { buffer: Buffer }) {
    return saveProductPhoto(file);
  }

  @Post()
  @AdminOnly()
  async create(@Body() dto: ProductDto) {
    return createProduct(this.db, dto, null);
  }

  @Patch(':id')
  @AdminOnly()
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateProductDto) {
    return updateProduct(this.db, await findProduct(this.db, id), dto);
  }

  /** Archives the product: it leaves the shop and old orders stay complete. */
  @Delete(':id')
  @HttpCode(204)
  @AdminOnly()
  async archive(@Param('id', ParseUUIDPipe) id: string) {
    await findProduct(this.db, id);
    await this.db.manager.update(Product, id, { status: 'archived' });
  }
}
