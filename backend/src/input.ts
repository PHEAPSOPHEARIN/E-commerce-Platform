import { randomBytes } from 'node:crypto';
import { ArgumentMetadata, BadRequestException, Injectable, ParseIntPipe } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { EntityManager, EntityTarget, QueryFailedError } from 'typeorm';

/** True for a "unique value already exists" error from PostgreSQL or MySQL. */
export function isDuplicate(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const { code } = error.driverError as { code?: string };
  return code === '23505' || code === 'ER_DUP_ENTRY';
}

/** Largest value of an `int` column. Bigger numbers make the database fail. */
export const MAX_ID = 2_147_483_647;

/** Reads an id from the URL and rejects values the database cannot hold. */
@Injectable()
export class IdPipe extends ParseIntPipe {
  async transform(value: string, metadata: ArgumentMetadata): Promise<number> {
    const id = await super.transform(value, metadata);
    if (id < 1 || id > MAX_ID) throw new BadRequestException(`${metadata.data} is out of range`);
    return id;
  }
}

/** Removes surrounding spaces, so text made only of spaces counts as empty. */
export const Trim = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

/** "Galaxy S25" becomes "galaxy-s25", with a random ending if that is taken. */
export async function uniqueSlug(db: EntityManager, entity: EntityTarget<{ slug: string }>, name: string) {
  // \p{M} keeps the vowel marks of Khmer and similar scripts.
  const words = name.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu);
  const base = (words?.join('-') ?? 'item').slice(0, 100);
  let slug = base;
  while (await db.exists(entity, { where: { slug }, withDeleted: true })) slug = `${base}-${randomBytes(3).toString('hex')}`;
  return slug;
}
