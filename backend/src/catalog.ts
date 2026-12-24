import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { Can, StaffOnly } from './auth';
import { Brand, Category, Product, Promotion } from './entities';
import { IdPipe, isDuplicate, Trim, uniqueSlug } from './input';

class NameDto {
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;
}

/** The id of the category or brand with this name, creating it if it is new. */
export async function remember(db: EntityManager, entity: typeof Category | typeof Brand, name?: string | null) {
  if (!name) return null;
  const found = await db.findOneBy(entity, { name });
  if (found) return found.id;
  try {
    return (await db.save(db.create(entity, { name, slug: await uniqueSlug(db, entity, name) }))).id;
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    return (await db.findOneByOrFail(entity, { name })).id;
  }
}

/** Categories and brands work the same way: a list of names that products use. */
function namesController(
  path: 'categories' | 'brands',
  entity: typeof Category | typeof Brand,
  field: 'categoryId' | 'brandId',
) {
  @Controller(path)
  class NamesController {
    constructor(@InjectDataSource() readonly db: DataSource) {}

    @Get()
    @StaffOnly()
    async list() {
      const rows = await this.db.manager.find(entity, { order: { name: 'ASC' } });
      return Promise.all(
        rows.map(async (row) => ({
          ...row,
          productCount: await this.db.manager.countBy(Product, { [field]: row.id }),
        })),
      );
    }

    @Post()
    @Can(`${path}.manage`)
    async create(@Body() { name }: NameDto) {
      try {
        const slug = await uniqueSlug(this.db.manager, entity, name);
        return await this.db.manager.save(this.db.manager.create(entity, { name, slug }));
      } catch (error) {
        if (isDuplicate(error)) throw new ConflictException(`${name} already exists`);
        throw error;
      }
    }

    @Patch(':id')
    @Can(`${path}.manage`)
    async rename(@Param('id', IdPipe) id: number, @Body() { name }: NameDto) {
      await this.find(id);
      try {
        await this.db.manager.update(entity, id, { name });
        return { id, name };
      } catch (error) {
        if (isDuplicate(error)) throw new ConflictException(`${name} already exists`);
        throw error;
      }
    }

    @Delete(':id')
    @HttpCode(204)
    @Can(`${path}.manage`)
    async remove(@Param('id', IdPipe) id: number) {
      const row = await this.find(id);
      const inUse =
        // Deleted products still point here, because old orders point at them.
        (await this.db.manager.count(Product, { where: { [field]: id }, withDeleted: true })) +
        (await this.db.manager.countBy(Promotion, { [field]: id }));
      if (inUse) throw new ConflictException(`${row.name} is used by products or promotions`);
      if (entity === Category && (await this.db.manager.existsBy(Category, { parentId: id }))) {
        throw new ConflictException(`${row.name} has subcategories`);
      }
      await this.db.manager.delete(entity, id);
    }

    async find(id: number) {
      const row = await this.db.manager.findOneBy(entity, { id });
      if (!row) throw new NotFoundException('Not found');
      return row;
    }
  }
  return NamesController;
}

export const CategoriesController = namesController('categories', Category, 'categoryId');
export const BrandsController = namesController('brands', Brand, 'brandId');
