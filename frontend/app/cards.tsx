'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Product } from '../../packages/shared/types';
import { t } from './i18n';
import { Icon } from './icons';
import { money, Picture, useAddToCart, useStore } from './lib';

export function ProductCard({ product }: { product: Product }) {
  const add = useAddToCart();
  const router = useRouter();
  const { wishlist, toggleWish } = useStore();
  const [error, setError] = useState('');
  const liked = wishlist.includes(product.id);
  // With a choice of size or color, the product page asks which one.
  const quickAdd = () =>
    product.variants.length === 1
      ? add(product.variants[0].id).catch((e) => setError(e.message))
      : router.push(`/product/${product.id}`);
  return (
    <article className="card">
      <Link href={`/product/${product.id}`}><Picture product={product} /></Link>
      <button className={liked ? 'wish on' : 'wish'} onClick={() => toggleWish(product.id)} aria-label={t('Save to wishlist')} aria-pressed={liked}>
        <Icon name="heart" size={18} />
      </button>
      <div className="info">
        <Link href={`/product/${product.id}`}><strong>{product.name}</strong></Link>
        <span className="muted">{product.category}</span>
        <div className="row">
          <span className="price">
            {product.priceCents === product.maxPriceCents ? money(product.priceCents) : t('From {price}', { price: money(product.priceCents) })}
          </span>
          <button className="round" disabled={!product.stock} title={t(product.stock ? 'Add to cart' : 'Sold out')} aria-label={t('Add to cart')} onClick={quickAdd}>
            <Icon name="cart" size={18} />
          </button>
        </div>
        {!product.stock && <span className="muted">{t('Sold out')}</span>}
        {error && <span className="error">{error}</span>}
      </div>
    </article>
  );
}
