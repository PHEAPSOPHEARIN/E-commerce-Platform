'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import type { Order, Page, Permission } from '../../../packages/shared/types';
import { Icon, type IconName } from '../icons';
import { getLanguage, t } from '../i18n';
import { api, LanguageButton, useStore } from '../lib';
import './admin.css';

// No permission means any staff; 'admin' means admins only.
type Entry = [href: string, label: string, icon: IconName, need?: Permission | 'admin'];
const GROUPS: [string, Entry[]][] = [
  ['', [
    ['/admin', 'Dashboard', 'dashboard'],
    ['/admin/products', 'Product', 'box', 'products'],
    ['/admin/orders', 'Orders', 'cart', 'orders'],
    ['/admin/customers', 'Customers', 'users', 'admin'],
  ]],
  ['Catalog', [
    ['/admin/categories', 'Categories', 'tag', 'categories'],
    ['/admin/brands', 'Brands', 'badge', 'brands'],
    ['/admin/promotions', 'Promotions', 'percent', 'promotions'],
  ]],
  ['Settings', [['/admin/roles', 'Roles & Permissions', 'shield', 'admin']]],
];

export default function AdminLayout({ children }: { children: ReactNode }) {
  const { user, ready, signOut } = useStore();
  const pathname = usePathname();
  const router = useRouter();
  const [find, setFind] = useState('');
  const [dark, setDark] = useState(false);
  const [pending, setPending] = useState(0);
  const findBox = useRef<HTMLInputElement>(null);

  // The API checks permissions too; this only hides what would fail.
  const allowed = (need?: Permission | 'admin') =>
    !need || user?.role === 'admin' || (need !== 'admin' && !!user?.staffRole?.permissions.includes(need));
  const staff = !!user && user.role !== 'customer';
  const seesOrders = staff && allowed('orders');

  useEffect(() => setDark(localStorage.getItem('admin-theme') === 'dark'), []);
  useEffect(() => {
    if (!seesOrders) return;
    api<Page<Order>>('/orders?pageSize=100')
      .then((orders) => setPending(orders.items.filter((order) => order.status === 'pending').length))
      .catch(() => {});
  }, [seesOrders, pathname]);
  useEffect(() => {
    // Ctrl+K jumps to the menu search; a click elsewhere closes open menus.
    const key = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        findBox.current?.focus();
      }
    };
    const click = (event: MouseEvent) => {
      for (const menu of document.querySelectorAll<HTMLDetailsElement>('details.drop[open]')) {
        if (!menu.contains(event.target as Node)) menu.open = false;
      }
    };
    document.addEventListener('keydown', key);
    document.addEventListener('click', click);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('click', click);
    };
  }, []);

  if (!ready) return null;
  if (!user || user.role === 'customer') {
    return (
      <div className="form" style={{ marginTop: 64 }}>
        <h1>{t('Admin only')}</h1>
        <p className="muted">{t(user ? 'This account is not an admin.' : 'Log in with an admin account.')}</p>
        {user ? <button onClick={signOut}>{t('Log out')}</button> : <Link className="button" href="/login">{t('Log in')}</Link>}
      </div>
    );
  }

  const current = GROUPS.flatMap(([, entries]) => entries).find(([href]) => href === pathname);
  const now = new Date();

  function theme() {
    localStorage.setItem('admin-theme', dark ? 'light' : 'dark');
    setDark(!dark);
  }
  function searchProducts(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = String(new FormData(event.currentTarget).get('search')).trim().slice(0, 100);
    router.push(term ? `/admin/products?search=${encodeURIComponent(term)}` : '/admin/products');
  }

  return (
    <div className={dark ? 'admin dark' : 'admin'}>
      <aside>
        <Link href="/admin" className="a-brand">
          <span><Icon name="store" /></span>
          <div>Viva<small>{t('Sell Smart, Grow Bigger.')}</small></div>
        </Link>
        <input ref={findBox} placeholder={t('Search menu…  Ctrl K')} aria-label={t('Search menu')} value={find} onChange={(e) => setFind(e.target.value)} />
        <div className="menu">
          {GROUPS.map(([title, entries]) => {
            const visible = entries.filter(([, label, , need]) => allowed(need) && `${label} ${t(label)}`.toLowerCase().includes(find.trim().toLowerCase()));
            if (!visible.length) return null;
            return (
              <div className="menu" key={title}>
                {title && <p>{t(title)}</p>}
                {visible.map(([href, label, icon]) => (
                  <Link key={href} href={href} className={href === pathname ? 'on' : ''}><Icon name={icon} size={18} />{t(label)}</Link>
                ))}
              </div>
            );
          })}
        </div>
        <div className="menu a-bottom">
          <Link href="/"><Icon name="store" size={18} />{t('View shop')}</Link>
          <button onClick={signOut}><Icon name="logout" size={18} />{t('Log out')}</button>
          <div className="a-user">
            <i>{user.name[0]?.toUpperCase()}</i>
            <div><strong>{user.name}</strong><small>{t(user.staffRole?.name ?? user.role)}</small></div>
          </div>
        </div>
      </aside>
      <div className="a-body">
        <div className="a-top">
          {allowed('products') ? (
            <form className="a-search" onSubmit={searchProducts}>
              <Icon name="search" size={18} />
              <input name="search" placeholder={t('Search products…')} aria-label={t('Search products')} />
            </form>
          ) : <span style={{ marginRight: 'auto' }} />}
          {seesOrders && (
            <Link href="/admin/orders" className="icon-button" title={t('{count} pending orders', { count: pending })} aria-label={t('{count} pending orders', { count: pending })}>
              <Icon name="bell" />{!!pending && <b>{pending}</b>}
            </Link>
          )}
          <button className="icon-button" onClick={theme} aria-label={t(dark ? 'Light mode' : 'Dark mode')}><Icon name={dark ? 'sun' : 'moon'} /></button>
          <LanguageButton />
          <div className="a-date">
            <Icon name="calendar" />
            <div>
              {now.toLocaleDateString(getLanguage() === 'km' ? 'km-KH' : 'en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}
              <small>{t('Have a productive day!')}</small>
            </div>
          </div>
        </div>
        <div className="a-page">
          {allowed(current?.[3]) ? children : <p className="error">{t('You do not have permission to open this page.')}</p>}
        </div>
      </div>
    </div>
  );
}
