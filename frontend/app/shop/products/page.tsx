'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import type { Category, MyShop, Product } from '../../../../packages/shared/types';
import { ProductForm } from '../../admin/product-form';
import { fetchAll, Pager } from '../../admin/ui';
import { useLoad } from '../../admin/use-load';
import { t } from '../../i18n';
import { api, money } from '../../lib';

export default function ShopProducts() {
  const [page, setPage] = useState(1);
  // undefined: form closed, null: new product.
  const [editing, setEditing] = useState<Product | null>();
  const load = useCallback(async () => {
    const [shop, products, categories] = await Promise.all([
      api<MyShop>('/my-shop'),
      fetchAll<Product>('/my-shop/products'),
      api<Category[]>('/categories'),
    ]);
    return { shop, products, categories };
  }, []);
  const { data, message, busy, run } = useLoad(load);
  const rows = data?.products ?? [];
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / 10)));

  async function save(body: () => unknown) {
    const saved = await run(async () =>
      editing ? api(`/my-shop/products/${editing.id}`, 'PATCH', body()) : api('/my-shop/products', 'POST', body()),
    );
    if (saved) setEditing(undefined);
  }

  function archive(product: Product) {
    const what = `"${product.name}"`;
    if (confirm(t('Archive {what}? It will leave the shop.', { what }))) run(() => api(`/my-shop/products/${product.id}`, 'DELETE'));
  }

  return (
    <>
      <div className="head">
        <div>
          <h1>{t('My products')}</h1>
          <p>{t('Add, change and remove what you sell')}</p>
        </div>
        <button onClick={() => setEditing(null)}>{t('Add New Product')}</button>
      </div>
      {message && <p className="error">{message}</p>}
      {data && !data.shop.qrUrl && (
        <p className="error">{t('You need a QR code before a product can be set to active.')} <Link href="/shop/qr">{t('Payment QR code')} →</Link></p>
      )}
      <div className="table">
        <table>
          <thead>
            <tr><th>{t('Product')}</th><th>{t('Price')}</th><th>{t('Stock')}</th><th>{t('Status')}</th><th>{t('Actions')}</th></tr>
          </thead>
          <tbody>
            {rows.slice((current - 1) * 10, current * 10).map((product) => (
              <tr key={product.id}>
                <td>
                  <span className="product-cell">
                    {product.imageUrl ? <img className="thumb" src={product.imageUrl} alt="" /> : <span className="thumb">{product.name[0]}</span>}
                    {product.name}
                  </span>
                </td>
                <td>{money(product.priceCents)}</td>
                <td>{t('{count} pcs', { count: product.stock })}</td>
                <td><span className={product.status === 'active' ? 'pill' : 'pill low'}>{t(product.status)}</span></td>
                <td>
                  <button className="light" onClick={() => setEditing(product)}>{t('Edit')}</button>
                  {product.status !== 'archived' && <button className="light" disabled={busy} onClick={() => archive(product)}>{t('Archive')}</button>}
                </td>
              </tr>
            ))}
            {data && !rows.length && <tr><td colSpan={5} className="muted">{t('Nothing here yet.')}</td></tr>}
          </tbody>
        </table>
      </div>
      <Pager page={current} pageSize={10} total={rows.length} onChange={setPage} />

      {editing !== undefined && data && (
        <ProductForm
          key={editing?.id ?? 'new'}
          product={editing}
          categories={data.categories}
          message={message}
          busy={busy}
          uploadPath="/my-shop/images"
          onSave={save}
          onClose={() => setEditing(undefined)}
        />
      )}
    </>
  );
}
