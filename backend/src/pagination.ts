import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class PageQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize: number = 20;
}

export function toPage<T>([items, total]: [T[], number], query: PageQuery) {
  return { items, total, page: query.page, pageSize: query.pageSize };
}

export function skipTake(query: PageQuery) {
  return { skip: (query.page - 1) * query.pageSize, take: query.pageSize };
}
