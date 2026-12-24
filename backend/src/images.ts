// Photos that people upload: payment slips and shops' QR codes.
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { BadRequestException } from '@nestjs/common';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export const IMAGES = [
  { ext: '.jpg', type: 'image/jpeg', is: (b: Buffer) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: '.png', type: 'image/png', is: (b: Buffer) => b.toString('latin1', 0, 8) === '\x89PNG\r\n\x1a\n' },
  { ext: '.webp', type: 'image/webp', is: (b: Buffer) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' },
];

/** Saves the photo and returns its key. The content decides the type, not the file name. */
export async function saveImage(directory: string, data: Buffer, code = 'invalid_image') {
  const image = IMAGES.find((kind) => kind.is(data));
  if (!image) {
    throw new BadRequestException({ statusCode: 400, code, message: 'Send a JPG, PNG or WebP photo' });
  }
  const key = randomUUID() + image.ext;
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, key), data);
  return key;
}

/** Where apps reach this server. */
export const publicHost = () => (process.env.PUBLIC_URL || `http://localhost:${process.env.PORT ?? 4000}`).replace(/\/$/, '');

export const qrDirectory = () => resolve(process.env.QR_DIR || join(__dirname, '..', 'private', 'qr'));
export const qrUrl = (key: string | null) => (key ? `${publicHost()}/api/shop-qr/${key}` : null);
