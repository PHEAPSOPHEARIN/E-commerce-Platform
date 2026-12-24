import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { PartialType } from '@nestjs/mapped-types';
import { InjectDataSource } from '@nestjs/typeorm';
import { IsInt, IsOptional, IsString, IsUrl, Max, MaxLength, Min, MinLength } from 'class-validator';
import { Brackets, DataSource, EntityManager } from 'typeorm';
import { Principal } from './access';
import { Can, CurrentUser } from './auth';
import { remember } from './catalog';
import { Brand, Category, Product, ProductImage } from './entities';
import { IdPipe, Trim, uniqueSlug } from './input';
import { PageQuery, skipTake, toPage } from './pagination';
import { imageUrl, PRODUCT_RELATIONS, publicProducts } from './pricing';

class ProductDto {
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name: string;

  @IsString()
  @MaxLength(5000)
  description: string;

  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  category: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  brand?: string | null;

  @IsInt()
  @Min(1)
  @Max(100_000_000)
  priceCents: number;

  @IsInt()
  @Min(0)
  @Max(1_000_000)
  stock: number;

  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true, require_tld: false })
  @MaxLength(1000)
  imageUrl?: string | null;
}

// `null` is only meaningful for brand and imageUrl, so other fields must not be null.
class UpdateProductDto extends PartialType(ProductDto, { skipNullProperties: false }) {}

class ProductQuery extends PageQuery {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;
}

/** A vendor may only change the products of their own store. */
function storeOf(user: Principal): number | null {
  if (!user.isVendor) return null;
  if (!user.vendorId) throw new ForbiddenException('Your store is not active');
  return user.vendorId;
}

async function setImage(db: EntityManager, product: Product, url: string | null) {
  const shown = imageUrl(product);
  // The form sends back what it was shown. Unchanged means leave the row alone.
  if (url === shown) return;
  const primary = product.images.find((image) => image.isPrimary);
  if (!url) await db.delete(ProductImage, primary!.id);
  else if (primary) await db.update(ProductImage, primary.id, { url });
  else await db.insert(ProductImage, { productId: product.id, url, isPrimary: true });
}

@Controller('products')
export class ProductsController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  @Get()
  async list(@Query() query: ProductQuery) {
    const builder = this.db
      .getRepository(Product)
      .createQueryBuilder('product')
      .leftJoinAndSelect('product.category', 'category')
      .leftJoinAndSelect('product.brand', 'brand')
      .leftJoinAndSelect('product.images', 'image')
      .where('product.status = :status', { status: 'active' })
      .orderBy('product.id', 'DESC');
    if (query.category) {
      builder.andWhere('product.categoryId IN (:...ids)', { ids: await this.categoryTree(query.category) });
    }
    if (query.search) {
      // '!' is the escape character because it behaves the same in PostgreSQL and MySQL.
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
    return toPage([await publicProducts(this.db.manager, items), total], query);
  }

  /** Names of the categories that have products. */
  @Get('categories')
  async categories(): Promise<string[]> {
    const rows = await this.db
      .getRepository(Product)
      .createQueryBuilder('product')
      .innerJoin('product.category', 'category')
      .select('DISTINCT category.name', 'name')
      .where('product.status = :status', { status: 'active' })
      .orderBy('name')
      .getRawMany<{ name: string }>();
    return rows.map((row) => row.name);
  }

  @Get(':id')
  async get(@Param('id', IdPipe) id: number) {
    return (await publicProducts(this.db.manager, [await this.find(id)]))[0];
  }

  @Post()
  @Can('products.create')
  async create(@CurrentUser() user: Principal, @Body() dto: ProductDto) {
    const vendorId = storeOf(user);
    const categoryId = (await remember(this.db.manager, Category, dto.category))!;
    const brandId = await remember(this.db.manager, Brand, dto.brand);
    const id = await this.db.transaction(async (tx) => {
      const product = await tx.save(
        tx.create(Product, {
          vendorId,
          categoryId,
          brandId,
          name: dto.name,
          slug: await uniqueSlug(tx, Product, dto.name),
          description: dto.description,
          priceCents: dto.priceCents,
          stockQty: dto.stock,
        }),
      );
      if (dto.imageUrl) {
        await tx.insert(ProductImage, { productId: product.id, url: dto.imageUrl, isPrimary: true });
      }
      return product.id;
    });
    return this.get(id);
  }

  @Patch(':id')
  @Can('products.update')
  async update(@CurrentUser() user: Principal, @Param('id', IdPipe) id: number, @Body() dto: UpdateProductDto) {
    const product = await this.findOwned(user, id);
    const changes: Partial<Product> = {};
    if (dto.name !== undefined) changes.name = dto.name;
    if (dto.description !== undefined) changes.description = dto.description;
    if (dto.priceCents !== undefined) changes.priceCents = dto.priceCents;
    if (dto.stock !== undefined) changes.stockQty = dto.stock;
    if (dto.category !== undefined) changes.categoryId = (await remember(this.db.manager, Category, dto.category))!;
    if (dto.brand !== undefined) changes.brandId = await remember(this.db.manager, Brand, dto.brand);

    await this.db.transaction(async (tx) => {
      if (Object.keys(changes).length) await tx.update(Product, id, changes);
      if (dto.imageUrl !== undefined) await setImage(tx, product, dto.imageUrl);
    });
    return this.get(id);
  }

  @Delete(':id')
  @HttpCode(204)
  @Can('products.delete')
  async remove(@CurrentUser() user: Principal, @Param('id', IdPipe) id: number) {
    await this.findOwned(user, id);
    await this.db.manager.softDelete(Product, id);
  }

  private async find(id: number) {
    const product = await this.db.manager.findOne(Product, {
      where: { id, status: 'active' },
      relations: PRODUCT_RELATIONS,
    });
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }

  private async findOwned(user: Principal, id: number) {
    const product = await this.find(id);
    const store = storeOf(user);
    if (store && product.vendorId !== store) {
      throw new ForbiddenException('This product belongs to another store');
    }
    return product;
  }

  /** Ids of a category and everything under it. */
  private async categoryTree(name: string) {
    const all = await this.db.manager.find(Category, { order: { level: 'ASC' } });
    const ids = new Set(all.filter((category) => category.name === name).map((category) => category.id));
    for (const category of all) {
      if (category.parentId && ids.has(category.parentId)) ids.add(category.id);
    }
    // An empty list is not valid SQL; -1 matches nothing.
    return ids.size ? [...ids] : [-1];
  }
}
