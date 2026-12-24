'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { Product } from '../../packages/shared/types';
import { Icon } from './icons';
import { t } from './i18n';
import { money, Picture, useAddToCart, useStore } from './lib';

export function ProductCard({ product }: { product: Product }) {
  const add = useAddToCart();
  const { wishlist, toggleWish } = useStore();
  const [error, setError] = useState('');
  const liked = wishlist.includes(product.id);
  const sale = product.salePriceCents;
  return (
    <article className="card">
      <Link href={`/product/${product.id}`}><Picture product={product} /></Link>
      {sale !== null && <span className="off">-{Math.round((1 - sale / product.priceCents) * 100)}%</span>}
      <button className={liked ? 'wish on' : 'wish'} onClick={() => toggleWish(product.id)} aria-label={t('Save to wishlist')} aria-pressed={liked}>
        <Icon name="heart" size={18} />
      </button>
      <div className="info">
        <Link href={`/product/${product.id}`}><strong>{product.name}</strong></Link>
        <span className="muted">{product.category}</span>
        <div className="row">
          <span>
            <span className="price">{money(sale ?? product.priceCents)}</span>
            {sale !== null && <s>{money(product.priceCents)}</s>}
          </span>
          <button className="round" disabled={!product.stock} title={t(product.stock ? 'Add to cart' : 'Sold out')} aria-label={t('Add to cart')} onClick={() => add(product).catch((e) => setError(e.message))}>
            <Icon name="cart" size={18} />
          </button>
        </div>
        {!product.stock && <span className="muted">{t('Sold out')}</span>}
        {error && <span className="error">{error}</span>}
      </div>
    </article>
  );
}
