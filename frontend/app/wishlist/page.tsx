'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Product } from '../../../packages/shared/types';
import { ProductCard } from '../cards';
import { t } from '../i18n';
import { api, useStore } from '../lib';

export default function Wishlist() {
  const { wishlist } = useStore();
  const [products, setProducts] = useState<Product[]>([]);

  useEffect(() => {
    let stale = false;
    // Deleted products fail to load and are left out.
    Promise.allSettled(wishlist.map((id) => api<Product>(`/products/${id}`))).then((results) => {
      if (!stale) setProducts(results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])));
    });
    return () => {
      stale = true;
    };
  }, [wishlist]);

  return (
    <>
      <h1>{t('Your wishlist')}</h1>
      {!wishlist.length && <p className="muted">{t('Nothing saved yet.')} <Link href="/">{t('Browse products')}</Link></p>}
      <div className="grid">
        {products.map((product) => <ProductCard key={product.id} product={product} />)}
      </div>
    </>
  );
}
