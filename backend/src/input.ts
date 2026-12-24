import { createHash, randomBytes } from 'node:crypto';
import { Transform } from 'class-transformer';
import { EntityManager, EntityTarget, QueryFailedError } from 'typeorm';

/** True for a "unique value already exists" error. */
export function isDuplicate(error: unknown): boolean {
  return error instanceof QueryFailedError && (error.driverError as { code?: string }).code === '23505';
}

/** Removes surrounding spaces, so text made only of spaces counts as empty. */
export const Trim = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

/** A long random secret for a login session or a guest cart. */
export const newToken = () => randomBytes(32).toString('base64url');
/** Only this is stored, so a copy of the database cannot be used to log in. */
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** "Galaxy S25" becomes "galaxy-s25", with a random ending if that is taken. */
export async function uniqueSlug(db: EntityManager, entity: EntityTarget<{ slug: string }>, name: string) {
  // \p{M} keeps the vowel marks of Khmer and similar scripts.
  const words = name.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu);
  const base = (words?.join('-') ?? 'item').slice(0, 100);
  let slug = base;
  while (await db.existsBy(entity, { slug })) slug = `${base}-${randomBytes(3).toString('hex')}`;
  return slug;
}
