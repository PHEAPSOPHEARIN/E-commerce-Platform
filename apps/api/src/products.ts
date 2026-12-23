import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { PartialType } from '@nestjs/mapped-types';
import { InjectRepository } from '@nestjs/typeorm';
import { IsInt, IsOptional, IsString, IsUrl, Max, MaxLength, Min, MinLength } from 'class-validator';
import { Brackets, Repository } from 'typeorm';
import { AdminOnly } from './auth';
import { Product } from './entities';
import { PageQuery, skipTake, toPage } from './pagination';

class ProductDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name: string;

  @IsString()
  @MaxLength(5000)
  description: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  category: string;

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

// `null` is only meaningful for imageUrl, so other fields must not be null.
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

@Controller('products')
export class ProductsController {
  constructor(@InjectRepository(Product) private readonly products: Repository<Product>) {}

  @Get()
  async list(@Query() query: ProductQuery) {
    const builder = this.products.createQueryBuilder('product').orderBy('product.id', 'DESC');
    if (query.category) builder.andWhere('product.category = :category', { category: query.category });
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
    return toPage(await builder.skip(skip).take(take).getManyAndCount(), query);
  }

  @Get('categories')
  async categories(): Promise<string[]> {
    const rows = await this.products
      .createQueryBuilder('product')
      .select('DISTINCT product.category', 'category')
      .orderBy('category')
      .getRawMany<{ category: string }>();
    return rows.map((row) => row.category);
  }

  @Get(':id')
  async get(@Param('id', ParseIntPipe) id: number) {
    const product = await this.products.findOneBy({ id });
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }

  @Post()
  @AdminOnly()
  create(@Body() dto: ProductDto) {
    return this.products.save(dto);
  }

  @Patch(':id')
  @AdminOnly()
  async update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateProductDto) {
    await this.get(id);
    if (Object.keys(dto).length) await this.products.update(id, dto);
    return this.get(id);
  }

  @Delete(':id')
  @HttpCode(204)
  @AdminOnly()
  async remove(@Param('id', ParseIntPipe) id: number) {
    await this.get(id);
    await this.products.softDelete(id);
  }
}
