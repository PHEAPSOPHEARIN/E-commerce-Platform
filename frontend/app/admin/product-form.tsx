'use client';

import { type ChangeEvent, type FormEvent, useState } from 'react';
import type { Category, Product, Variant } from '../../../packages/shared/types';
import { t } from '../i18n';
import { api } from '../lib';

/** One line of the variants part of the form. */
interface VariantRow {
  key: string;
  id?: string;
  sku: string;
  options: string;
  price: string;
  stock: string;
}
const emptyRow = (): VariantRow => ({ key: Math.random().toString(36), sku: '', options: '', price: '', stock: '0' });
const toRow = (v: Variant): VariantRow => ({
  key: v.id,
  id: v.id,
  sku: v.sku,
  options: Object.entries(v.options).map(([name, text]) => `${name}: ${text}`).join(', '),
  price: String(v.priceCents / 100),
  stock: String(v.stock),
});
/** "size: M, color: White" becomes {size: "M", color: "White"}. */
function parseOptions(text: string) {
  const options: Record<string, string> = {};
  for (const part of text.split(',')) {
    if (!part.trim()) continue;
    const [name, ...rest] = part.split(':');
    if (!name.trim() || !rest.join(':').trim()) throw new Error(t('Write options like this: size: M, color: White'));
    options[name.trim()] = rest.join(':').trim();
  }
  return options;
}

export function ProductForm({ product, categories, message, busy, uploadPath, onSave, onClose }: {
  product: Product | null;
  categories: Category[];
  message: string;
  busy: boolean;
  /** Where chosen photos are sent. */
  uploadPath: '/products/images' | '/my-shop/images';
  onSave: (body: () => unknown) => void;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<VariantRow[]>(() => product?.variants.map(toRow) ?? [emptyRow()]);
  const set = (key: string, field: keyof VariantRow, text: string) =>
    setRows((list) => list.map((row) => (row.key === key ? { ...row, [field]: text } : row)));

  const [images, setImages] = useState(() => product?.images.map((i) => i.url).join('\n') ?? '');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    setUploading(true);
    setUploadError('');
    try {
      for (const file of input.files ?? []) {
        const body = new FormData();
        body.append('image', file);
        const { url } = await api<{ url: string }>(uploadPath, 'POST', body);
        setImages((list) => [list.trim(), url].filter(Boolean).join('\n'));
      }
    } catch (error) {
      setUploadError((error as Error).message);
    }
    input.value = '';
    setUploading(false);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    onSave(() => ({
      name: form.name,
      description: form.description,
      categoryId: form.categoryId,
      status: form.status,
      images: form.images.split('\n').map((line) => line.trim()).filter(Boolean),
      variants: rows.map((row) => ({
        id: row.id,
        sku: row.sku,
        options: parseOptions(row.options),
        priceCents: Math.round(Number(row.price) * 100),
        stock: Number(row.stock),
      })),
    }));
  }

  return (
    <div className="modal">
      <form className="box fields" onSubmit={submit}>
        <h2 className="wide">{t(product ? 'Edit product' : 'New product')}</h2>
        <label>{t('Name')}<input name="name" required autoFocus maxLength={200} defaultValue={product?.name} /></label>
        <label>{t('Category')}
          <select name="categoryId" required defaultValue={product?.categoryId ?? ''}>
            <option value="" disabled>{t('Choose…')}</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label>{t('Status')}
          <select name="status" defaultValue={product?.status ?? 'draft'}>
            {['draft', 'active', 'archived'].map((s) => <option key={s} value={s}>{t(s)}</option>)}
          </select>
        </label>
        <label>{t('Upload photos')}
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={uploading} onChange={upload} />
          <span className="muted">{t(uploading ? 'Sending…' : 'JPG, PNG or WebP, 5 MB or less')}</span>
        </label>
        <label>{t('Images (one address per line)')}
          <textarea name="images" rows={3} value={images} onChange={(e) => setImages(e.target.value)} />
        </label>
        <label className="wide">{t('Description')}<textarea name="description" rows={3} maxLength={5000} defaultValue={product?.description} /></label>

        <fieldset className="wide variants">
          <legend>{t('Variants: what is sold')}</legend>
          {rows.map((row) => (
            <div className="variant" key={row.key}>
              <input required maxLength={100} placeholder="SKU" aria-label="SKU" value={row.sku} onChange={(e) => set(row.key, 'sku', e.target.value)} />
              <input placeholder="size: M, color: White" aria-label={t('Options')} value={row.options} onChange={(e) => set(row.key, 'options', e.target.value)} />
              <input type="number" required min="0" max="1000000" step="0.01" placeholder={t('Price ($)')} aria-label={t('Price ($)')} value={row.price} onChange={(e) => set(row.key, 'price', e.target.value)} />
              <input type="number" required min="0" max="1000000" step="1" placeholder={t('Stock')} aria-label={t('Stock')} value={row.stock} onChange={(e) => set(row.key, 'stock', e.target.value)} />
              <button type="button" className="light" disabled={rows.length === 1} aria-label={t('Remove')} onClick={() => setRows((list) => list.filter((r) => r.key !== row.key))}>✕</button>
            </div>
          ))}
          <button type="button" className="light" onClick={() => setRows((list) => [...list, emptyRow()])}>{t('Add variant')}</button>
        </fieldset>

        {!categories.length && <p className="error wide">{t('Add a category first, on the Categories page.')}</p>}
        {uploadError && <p className="error wide">{uploadError}</p>}
        {message && <p className="error wide">{message}</p>}
        <div className="wide actions">
          <button disabled={busy || uploading}>{t(product ? 'Save changes' : 'Add product')}</button>
          <button type="button" className="light" onClick={onClose}>{t('Close')}</button>
        </div>
      </form>
    </div>
  );
}
