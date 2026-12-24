'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import type { Category, Page, Product } from '../../packages/shared/types';
import { ProductCard } from './cards';
import { t } from './i18n';
import { api } from './lib';

// Pictures for known category names; other categories show their first letter.
const ICONS: Record<string, string> = {
  Electronics: 'electronics', Fashion: 'fashion', Clothing: 'fashion', Home: 'home', 'Home & Living': 'home',
  Beauty: 'beauty', Sports: 'sports', 'Toys & Kids': 'toys', Books: 'books', 'Pet Supplies': 'pets',
};

const BANNERS = [
  ['fashion', 'New Arrivals', 'Fresh Styles Just In'],
  ['home', 'Home Refresh', 'Make Your Space Better'],
  ['tech', 'Tech Essentials', 'Upgrade Your Lifestyle'],
];

function Shop() {
  const search = useSearchParams().get('search') ?? '';
  const [categories, setCategories] = useState<Category[]>([]);
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Page<Product>>();
  const [message, setMessage] = useState('');

  useEffect(() => {
    // Categories with something to buy.
    api<Category[]>('/categories').then((all) => setCategories(all.filter((c) => c.productCount))).catch(() => {});
  }, []);
  useEffect(() => setPage(1), [search, category]);
  useEffect(() => {
    let stale = false;
    const query = new URLSearchParams({ page: String(page), pageSize: '10' });
    if (search) query.set('search', search);
    if (category) query.set('category', category);
    setMessage('');
    api<Page<Product>>(`/products?${query}`)
      .then((found) => !stale && setResult(found))
      .catch((error) => !stale && setMessage(error.message));
    return () => {
      stale = true;
    };
  }, [search, category, page]);

  const pages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;
  return (
    <>
      <section className="hero">
        <div>
          <h1>{t('Elevate Your Everyday')}</h1>
          <p>{t('Discover quality products across every category – made for the way you live.')}</p>
          <a className="button" href="#products">{t('Shop Now')} →</a>
          <ul>
            <li>{t('Premium Quality')}</li>
            <li>{t('Great Prices')}</li>
          </ul>
        </div>
      </section>

      <section id="categories" className="categories">
        {categories.map(({ id, name, slug }) => (
          <button key={id} className={slug === category ? 'on' : ''} onClick={() => setCategory(slug === category ? '' : slug)}>
            <span>{ICONS[name] ? <img src={`/viva/cat-${ICONS[name]}.png`} alt="" /> : name[0]}</span>
            {name}
          </button>
        ))}
        <button className={category ? '' : 'on'} onClick={() => setCategory('')}>
          <span>⠿</span>{t('View All')}
        </button>
      </section>

      <section id="products" className="panel">
        <h2>{search ? t('Results for “{search}”', { search }) : categories.find((c) => c.slug === category)?.name || t('Top Picks For You ✨')}</h2>
        {message && <p className="error">{message}</p>}
        {!result && !message && <p className="muted">{t('Loading…')}</p>}
        {result?.total === 0 && <p className="muted">{t('No products found.')}</p>}
        <div className="grid">
          {result?.items.map((product) => <ProductCard key={product.id} product={product} />)}
        </div>
        {pages > 1 && (
          <div className="row" style={{ justifyContent: 'center', marginTop: 24 }}>
            <button className="light" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('Previous')}</button>
            <span>{t('Page {page} of {pages}', { page, pages })}</span>
            <button className="light" disabled={page >= pages} onClick={() => setPage(page + 1)}>{t('Next')}</button>
          </div>
        )}
      </section>

      <section className="banners">
        {BANNERS.map(([key, label, title]) => (
          <Link key={key} href="#products" className={`banner ${key}`}>
            <small>{t(label)}</small>
            <h3>{t(title)}</h3>
            <span>{t('Shop Now')} →</span>
            <img src={`/viva/banner-${key}.png`} alt="" />
          </Link>
        ))}
      </section>

      <section className="panel">
        <h2>{t('Loved By Our Customers ♥')}</h2>
        <div className="reviews">
          {[1, 2, 3].map((n) => (
            <blockquote key={n}>
              <strong>{t('Customer name')}</strong>
              <p>{t('Sample text. A real customer review will appear here.')}</p>
            </blockquote>
          ))}
        </div>
      </section>
    </>
  );
}

export default function Home() {
  return <Suspense><Shop /></Suspense>;
}
