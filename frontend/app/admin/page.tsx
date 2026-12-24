'use client';

import Link from 'next/link';
import { useCallback } from 'react';
import type { Order, Page, Stats as Totals } from '../../../packages/shared/types';
import { t } from '../i18n';
import { api, money, useStore } from '../lib';
import { OrdersTable } from './orders-table';
import { Stats } from './ui';
import { useLoad } from './use-load';

export default function Dashboard() {
  const { user } = useStore();
  const load = useCallback(
    () => Promise.all([api<Totals>('/orders/stats'), api<Page<Order>>('/orders?pageSize=8')]),
    [],
  );
  const { data, message, busy, run, reload } = useLoad(load);
  const totals = data?.[0];

  return (
    <>
      <div className="head">
        <div>
          <h1>{t('Dashboard')}</h1>
          <p>{t('Welcome back, {name}', { name: user?.name ?? '' })}</p>
        </div>
        <button className="light" onClick={reload}>{t('Refresh')}</button>
      </div>
      {message && <p className="error">{message}</p>}
      {totals && (
        <Stats
          cards={[
            { label: t('Revenue'), value: money(totals.revenueCents), icon: 'chart', tone: 'blue', note: t('from paid orders') },
            { label: t('Shop sales'), value: money(totals.shopSalesCents), icon: 'store', tone: 'blue', note: t('paid to the shops') },
            { label: t('Orders'), value: totals.orders, icon: 'cart', tone: 'purple', note: t('all statuses') },
            { label: t('Products'), value: totals.products, icon: 'box', tone: 'orange', note: t('in the shop') },
            { label: t('Customers'), value: totals.customers, icon: 'users', tone: 'amber', note: t('registered') },
          ]}
        />
      )}
      <div className="bar"><h2>{t('Recent orders')}</h2><Link href="/admin/orders">{t('View all →')}</Link></div>
      <OrdersTable orders={data?.[1].items} busy={busy} run={run} />
    </>
  );
}
