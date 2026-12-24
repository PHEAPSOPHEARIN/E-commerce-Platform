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
  const canOrders = user?.role === 'admin' || !!user?.staffRole?.permissions.includes('orders');
  const load = useCallback(
    async () =>
      canOrders
        ? Promise.all([api<Totals>('/orders/stats'), api<Page<Order>>('/orders?pageSize=8')])
        : null,
    [canOrders],
  );
  const { data, message, busy, run, reload } = useLoad(load);
  const totals = data?.[0];

  return (
    <>
      <div className="head">
        <div>
          <h1>{t('Dashboard')}</h1>
          <p>{canOrders ? t('Welcome back, {name}', { name: user?.name ?? '' }) : t('Choose a page from the menu.')}</p>
        </div>
        {canOrders && <button className="light" onClick={reload}>{t('Refresh')}</button>}
      </div>
      {message && <p className="error">{message}</p>}
      {totals && (
        <Stats
          cards={[
            { label: t('Revenue'), value: money(totals.revenueCents), icon: 'chart', tone: 'blue', note: t('excludes cancelled orders') },
            { label: t('Orders'), value: totals.orders, icon: 'cart', tone: 'purple', note: t('all statuses') },
            { label: t('Products'), value: totals.products, icon: 'box', tone: 'orange', note: t('in the shop') },
            { label: t('Customers'), value: totals.customers, icon: 'users', tone: 'amber', note: t('registered') },
          ]}
        />
      )}
      {canOrders && (
        <>
          <div className="bar"><h2>{t('Recent orders')}</h2><Link href="/admin/orders">{t('View all →')}</Link></div>
          <OrdersTable orders={data?.[1].items} busy={busy} run={run} />
        </>
      )}
    </>
  );
}
