'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { Product } from '../../../../packages/shared/types';
import { t } from '../../i18n';
import { api, money, optionText, Picture, useAddToCart } from '../../lib';

export default function ProductPage() {
  const { id } = useParams<{ id: string }>();
  const [product, setProduct] = useState<Product>();
  const [chosen, setChosen] = useState('');
  const [message, setMessage] = useState('');
  const add = useAddToCart();

  useEffect(() => {
    api<Product>(`/products/${id}`).then(setProduct).catch((error) => setMessage(error.message));
  }, [id]);

  if (!product) return <p className="muted" style={{ marginTop: 28 }}>{message || t('Loading…')}</p>;
  const variant =
    product.variants.find((v) => v.id === chosen) ?? product.variants.find((v) => v.stock) ?? product.variants[0];
  const stock = variant?.stock ?? 0;
  return (
    <div className="split">
      <Picture product={product} />
      <div style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
        <span className="muted">{product.category}</span>
        {product.shopName && <span className="muted">{t('Sold by {shop}', { shop: product.shopName })}</span>}
        <h1 style={{ margin: 0 }}>{product.name}</h1>
        <span className="price">{money(variant?.priceCents ?? product.priceCents)}</span>
        <p>{product.description}</p>
        {product.variants.length > 1 && (
          <div className="options" role="group" aria-label={t('Choose one')}>
            {product.variants.map((v) => (
              <button
                key={v.id}
                className={v.id === variant.id ? '' : 'light'}
                aria-pressed={v.id === variant.id}
                onClick={() => { setChosen(v.id); setMessage(''); }}
              >
                {optionText(v.options) || v.sku}
              </button>
            ))}
          </div>
        )}
        <span className="muted">{stock ? t('{count} in stock', { count: stock }) : t('Sold out')}</span>
        <button disabled={!stock} onClick={() => add(variant.id).then(() => setMessage(t('Added to cart'))).catch((e) => setMessage(e.message))}>
          {t('Add to cart')}
        </button>
        {message && <p>{message}</p>}
      </div>
    </div>
  );
}
