'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { Product } from '../../../../packages/shared/types';
import { t } from '../../i18n';
import { api, money, Picture, useAddToCart } from '../../lib';

export default function ProductPage() {
  const { id } = useParams<{ id: string }>();
  const [product, setProduct] = useState<Product>();
  const [message, setMessage] = useState('');
  const add = useAddToCart();

  useEffect(() => {
    api<Product>(`/products/${id}`).then(setProduct).catch((error) => setMessage(error.message));
  }, [id]);

  if (!product) return <p className="muted" style={{ marginTop: 28 }}>{message || t('Loading…')}</p>;
  return (
    <div className="split">
      <Picture product={product} />
      <div style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
        <span className="muted">{product.category}</span>
        <h1 style={{ margin: 0 }}>{product.name}</h1>
        <span>
          <span className="price">{money(product.salePriceCents ?? product.priceCents)}</span>
          {product.salePriceCents !== null && <s>{money(product.priceCents)}</s>}
        </span>
        <p>{product.description}</p>
        <span className="muted">{product.stock ? t('{count} in stock', { count: product.stock }) : t('Sold out')}</span>
        <button disabled={!product.stock} onClick={() => add(product).then(() => setMessage(t('Added to cart'))).catch((e) => setMessage(e.message))}>
          {t('Add to cart')}
        </button>
        {message && <p>{message}</p>}
      </div>
    </div>
  );
}
