import {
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
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { AdminOnly } from './auth';
import { Category, Product } from './entities';
import { Trim, uniqueSlug } from './input';

class CategoryDto {
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsUUID()
  parentId?: string | null;
}

/** A category and everything under it. */
export function withChildren(categories: Category[], rootId: string): Set<string> {
  const ids = new Set([rootId]);
  for (let size = 0; size !== ids.size; ) {
    size = ids.size;
    for (const category of categories) {
      if (category.parentId && ids.has(category.parentId)) ids.add(category.id);
    }
  }
  return ids;
}

@Controller('categories')
export class CategoriesController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  /** `productCount` counts the active products in the category and its sub-categories. */
  @Get()
  async list() {
    const categories = await this.db.manager.find(Category, { order: { name: 'ASC' } });
    const products = await this.db.manager.find(Product, {
      where: { status: 'active' },
      select: { id: true, categoryId: true },
    });
    return categories.map((category) => {
      const ids = withChildren(categories, category.id);
      return { ...category, productCount: products.filter((p) => ids.has(p.categoryId)).length };
    });
  }

  @Post()
  @AdminOnly()
  async create(@Body() dto: CategoryDto) {
    if (dto.parentId) await this.find(dto.parentId);
    const slug = await uniqueSlug(this.db.manager, Category, dto.name);
    return this.db.manager.save(
      this.db.manager.create(Category, { name: dto.name, slug, parentId: dto.parentId ?? null }),
    );
  }

  /** The slug stays the same, so links to the category keep working. */
  @Patch(':id')
  @AdminOnly()
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CategoryDto) {
    await this.find(id);
    if (dto.parentId) {
      await this.find(dto.parentId);
      const below = withChildren(await this.db.manager.find(Category), id);
      if (below.has(dto.parentId)) throw new BadRequestException('A category cannot be inside itself');
    }
    await this.db.manager.update(Category, id, {
      name: dto.name,
      ...(dto.parentId !== undefined && { parentId: dto.parentId }),
    });
    return this.find(id);
  }

  @Delete(':id')
  @HttpCode(204)
  @AdminOnly()
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    const category = await this.find(id);
    if (await this.db.manager.existsBy(Product, { categoryId: id })) {
      throw new ConflictException(`${category.name} is used by products`);
    }
    if (await this.db.manager.existsBy(Category, { parentId: id })) {
      throw new ConflictException(`${category.name} has subcategories`);
    }
    await this.db.manager.delete(Category, id);
  }

  private async find(id: string) {
    const category = await this.db.manager.findOneBy(Category, { id });
    if (!category) throw new NotFoundException('Category not found');
    return category;
  }
}
