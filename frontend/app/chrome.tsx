'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { t } from './i18n';
import { Icon } from './icons';
import { LanguageButton, useStore } from './lib';

const PERKS = [
  ['truck', 'Free Shipping', 'On orders over $49'],
  ['returns', 'Easy Returns', '30 days return policy'],
  ['lock', 'Secure Payments', '100% secure checkout'],
  ['support', '24/7 Support', 'We’re here to help'],
] as const;

function Logo() {
  return (
    <Link href="/" className="logo">
      <svg width="38" height="44" viewBox="0 0 38 44" fill="none" stroke="currentColor" strokeWidth="2.500" aria-hidden>
        <path d="M3 13h32l-2 28H5zM12 17V9a7 7 0 0 1 14 0v8" />
        <path d="M13 33c0-8 5-11 12-11 0 8-5 11-12 11Zm0 0 7-7" />
      </svg>
      <span>ViVA<small>LIVE BETTER</small></span>
    </Link>
  );
}

export function Header() {
  const { user, cart, wishlist, signOut } = useStore();
  const router = useRouter();
  const pathname = usePathname();
  const count = cart.items.reduce((sum, item) => sum + item.quantity, 0);
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = String(new FormData(event.currentTarget).get('search')).trim();
    router.push(term ? `/?search=${encodeURIComponent(term)}#products` : '/');
  }
  // The dashboards have their own menus.
  if (pathname.startsWith('/admin') || pathname === '/shop' || pathname.startsWith('/shop/')) return null;
  const links = [
    ['/', 'Home'],
    ['/#products', 'Shop'],
    ['/#products', 'Deals'],
    ['/#products', 'New Arrivals'],
    ['/orders', 'Track Order'],
    ['/open-shop', 'Open a Shop'],
  ];
  return (
    <>
      <div className="topbar">
        <span><Icon name="truck" size={16} /> {t('Free Shipping on Orders Over $49')}</span>
        <span><Icon name="returns" size={16} /> {t('30-Day Easy Returns')}</span>
        <span><Icon name="lock" size={16} /> {t('Secure Payments')}</span>
        <LanguageButton className="language" />
      </div>
      <header>
        <div className="masthead">
          <Logo />
          <form className="search" onSubmit={search}>
            <input name="search" placeholder={t('Search products…')} aria-label={t('Search products')} />
            <button aria-label={t('Search')}><Icon name="search" /></button>
          </form>
          <div className="actions">
            {user ? (
              <a href="#" onClick={signOut}><Icon name="user" />{t('Log out')}</a>
            ) : (
              <Link href="/login"><Icon name="user" />{t('Account')}</Link>
            )}
            <Link href="/wishlist"><Icon name="heart" />{t('Wishlist')}{!!wishlist.length && <b>{wishlist.length}</b>}</Link>
            <Link href="/cart"><Icon name="cart" />{t('Cart')}{!!count && <b>{count}</b>}</Link>
          </div>
        </div>
        <nav>
          <Link href="/#categories" className="button"><Icon name="menu" size={18} /> {t('All Categories')}</Link>
          {links.map(([href, label]) => (
            <Link key={label} href={href} className={href === pathname ? 'on' : ''}>{t(label)}</Link>
          ))}
          {(user?.role === 'admin' || user?.role === 'master') && <Link href="/admin">{t('Dashboard')}</Link>}
          {user?.role === 'shop' && <Link href="/shop">{t('My shop')}</Link>}
        </nav>
      </header>
    </>
  );
}

export function Footer() {
  const [note, setNote] = useState('');
  return (
    <footer>
      <div className="perks">
        {PERKS.map(([icon, title, text]) => (
          <div key={title}>
            <Icon name={icon} size={30} />
            <span><strong>{t(title)}</strong>{t(text)}</span>
          </div>
        ))}
      </div>
      <div className="foot">
        <div className="columns">
          <div>
            <Logo />
            <p>{t('Your one-stop shop for quality products across every category. Live better with Viva.')}</p>
          </div>
          <div><strong>{t('Shop')}</strong><Link href="/#categories">{t('All Categories')}</Link><Link href="/#products">{t('New Arrivals')}</Link><Link href="/#products">{t('Deals')}</Link></div>
          <div><strong>{t('Customer Service')}</strong><Link href="/orders">{t('Track Order')}</Link><Link href="/cart">{t('Your Cart')}</Link><Link href="/wishlist">{t('Wishlist')}</Link><Link href="/open-shop">{t('Open a Shop')}</Link></div>
          <div>
            <strong>{t('Newsletter')}</strong>
            <form onSubmit={(e) => { e.preventDefault(); setNote(t('Sign-up is not available yet.')); }}>
              <input type="email" required placeholder={t('Enter your email address')} aria-label={t('Email address')} />
              <button>{t('Subscribe')}</button>
            </form>
            {note && <p>{note}</p>}
          </div>
        </div>
        <p className="copy">{t('© 2026 Viva. All rights reserved.')}</p>
      </div>
    </footer>
  );
}
