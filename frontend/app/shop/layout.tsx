'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import type { MyShop } from '../../../packages/shared/types';
import { t } from '../i18n';
import { Icon, type IconName } from '../icons';
import { api, LanguageButton, useStore } from '../lib';
import '../admin/admin.css';

const PAGES: [href: string, label: string, icon: IconName][] = [
  ['/shop', 'Orders', 'cart'],
  ['/shop/products', 'My products', 'box'],
  ['/shop/qr', 'Payment QR code', 'money'],
];

/** The dashboard of an approved shop. It looks like the admin's. */
export default function ShopLayout({ children }: { children: ReactNode }) {
  const { user, ready, signOut } = useStore();
  const pathname = usePathname();
  // undefined: still loading, null: no approved shop. The API checks this again on every request.
  const [shop, setShop] = useState<MyShop | null>();

  useEffect(() => {
    setShop(undefined);
    if (user) api<MyShop>('/my-shop').then(setShop).catch(() => setShop(null));
  }, [user]);

  if (!ready) return null;
  if (!user || shop === null) {
    return (
      <div className="form" style={{ marginTop: 64 }}>
        <h1>{t('My shop')}</h1>
        {user && <p className="muted">{t('You do not have an approved shop')}</p>}
        <Link className="button" href={user ? '/open-shop' : '/login?next=/shop'}>{t(user ? 'Open a Shop' : 'Log in')}</Link>
      </div>
    );
  }
  if (!shop) return null;

  return (
    <div className="admin">
      <aside>
        <Link href="/shop" className="a-brand">
          <span><Icon name="store" /></span>
          <div>{shop.shopName}<small>{t('My shop')}</small></div>
        </Link>
        <div className="menu">
          {PAGES.map(([href, label, icon]) => (
            <Link key={href} href={href} className={href === pathname ? 'on' : ''}><Icon name={icon} size={18} />{t(label)}</Link>
          ))}
        </div>
        <div className="menu a-bottom">
          <Link href="/"><Icon name="store" size={18} />{t('View shop')}</Link>
          <LanguageButton />
          <button onClick={signOut}><Icon name="logout" size={18} />{t('Log out')}</button>
        </div>
      </aside>
      <div className="a-body">
        <div className="a-page">{children}</div>
      </div>
    </div>
  );
}
