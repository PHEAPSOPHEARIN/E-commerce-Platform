'use client';

import { useCallback, useState } from 'react';
import type { OrderStatus, ShopOrder } from '../../../packages/shared/types';
import { OrdersTable } from '../admin/orders-table';
import { fetchAll, Pager } from '../admin/ui';
import { useLoad } from '../admin/use-load';
import { t } from '../i18n';

const TABS: ('all' | OrderStatus)[] = ['all', 'pending_payment', 'paid', 'shipped', 'delivered', 'cancelled', 'refunded'];

export default function ShopOrders() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('all');
  const [page, setPage] = useState(1);
  const load = useCallback(() => fetchAll<ShopOrder>('/my-shop/orders'), []);
  const { data, message, busy, run, reload } = useLoad(load);
  const matching = (status: (typeof TABS)[number]) => data?.filter((o) => status === 'all' || o.status === status) ?? [];
  const rows = matching(tab);
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / 10)));

  return (
    <>
      <div className="head">
        <div>
          <h1>{t('Orders')}</h1>
          <p>{t('Confirm payments and send your orders')}</p>
        </div>
        <button className="light" onClick={reload}>{t('Refresh')}</button>
      </div>
      {message && <p className="error">{message}</p>}
      <div className="bar">
        <div className="tools">
          {TABS.map((status) => (
            <button key={status} className={status === tab ? 'tab on' : 'tab'} onClick={() => { setTab(status); setPage(1); }}>
              {t(status)} ({matching(status).length})
            </button>
          ))}
        </div>
      </div>
      <OrdersTable base="/my-shop" orders={data && rows.slice((current - 1) * 10, current * 10)} busy={busy} run={run} />
      <Pager page={current} pageSize={10} total={rows.length} onChange={setPage} />
    </>
  );
}
