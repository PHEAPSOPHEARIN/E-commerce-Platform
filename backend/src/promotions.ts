import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { IsBoolean, IsInt, IsISO8601, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { Principal } from './access';
import { Can, CurrentUser } from './auth';
import { Brand, Category, Promotion } from './entities';
import { IdPipe, Trim } from './input';

class PromotionDto {
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;

  @IsInt()
  @Min(1)
  @Max(90)
  percent: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  brand?: string | null;

  @IsOptional()
  @IsISO8601()
  startsAt?: string | null;

  @IsOptional()
  @IsISO8601()
  endsAt?: string | null;

  @IsBoolean()
  active: boolean;
}

const RELATIONS = { category: true, brand: true, products: true } as const;

const describe = (promo: Promotion) => ({
  id: promo.id,
  name: promo.name,
  percent: promo.discountValue,
  category: promo.category?.name ?? null,
  brand: promo.brand?.name ?? null,
  startsAt: promo.startsAt,
  endsAt: promo.endsAt,
  active: promo.isActive,
  appliesTo: promo.appliesTo,
  productCount: promo.products.length,
});

@Controller('promotions')
@Can('promotions.manage')
export class PromotionsController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  @Get()
  async list() {
    const rows = await this.db.manager.find(Promotion, { relations: RELATIONS, order: { id: 'DESC' } });
    return rows.map(describe);
  }

  @Post()
  async create(@CurrentUser() user: Principal, @Body() dto: PromotionDto) {
    const { id } = await this.db.manager.save(
      this.db.manager.create(Promotion, { ...(await this.columns(dto)), createdBy: user.id }),
    );
    return describe(await this.find(id));
  }

  @Put(':id')
  async update(@Param('id', IdPipe) id: number, @Body() dto: PromotionDto) {
    const current = await this.find(id);
    const columns = await this.columns(dto);
    // A sale on chosen products stays that way unless a category or brand is picked,
    // so saving the form cannot spread the discount to the whole shop.
    if (current.appliesTo === 'specific_products' && !columns.categoryId && !columns.brandId) {
      columns.appliesTo = 'specific_products';
    }
    await this.db.manager.update(Promotion, id, columns);
    return describe(await this.find(id));
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', IdPipe) id: number) {
    await this.find(id);
    await this.db.manager.delete(Promotion, id);
  }

  private async columns(dto: PromotionDto) {
    const startsAt = dto.startsAt ? new Date(dto.startsAt) : null;
    const endsAt = dto.endsAt ? new Date(dto.endsAt) : null;
    if (startsAt && endsAt && endsAt < startsAt) {
      throw new BadRequestException('The end date is before the start date');
    }
    const category = dto.category ? await this.db.manager.findOneBy(Category, { name: dto.category }) : null;
    if (dto.category && !category) throw new BadRequestException('Unknown category');
    const brand = dto.brand ? await this.db.manager.findOneBy(Brand, { name: dto.brand }) : null;
    if (dto.brand && !brand) throw new BadRequestException('Unknown brand');

    return {
      name: dto.name,
      type: 'percentage',
      discountValue: dto.percent,
      appliesTo: (category ? 'category' : brand ? 'brand' : 'all') as Promotion['appliesTo'],
      categoryId: category?.id ?? null,
      brandId: brand?.id ?? null,
      startsAt,
      endsAt,
      isActive: dto.active,
    };
  }

  private async find(id: number) {
    const promotion = await this.db.manager.findOne(Promotion, { where: { id }, relations: RELATIONS });
    if (!promotion) throw new NotFoundException('Promotion not found');
    return promotion;
  }
}
