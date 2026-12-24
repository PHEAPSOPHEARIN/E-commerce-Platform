'use client';

import { useCallback, useState } from 'react';
import type { Order, OrderStatus } from '../../../../packages/shared/types';
import { OrdersTable } from '../orders-table';
import { t } from '../../i18n';
import { fetchAll, Pager } from '../ui';
import { useLoad } from '../use-load';

const TABS: ('all' | OrderStatus)[] = ['all', 'pending', 'confirmed', 'shipped', 'delivered', 'cancelled'];

export default function OrdersAdmin() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('all');
  const [page, setPage] = useState(1);
  const load = useCallback(() => fetchAll<Order>('/orders'), []);
  const { data, message, busy, run, reload } = useLoad(load);
  const matching = (status: (typeof TABS)[number]) => data?.filter((o) => status === 'all' || o.status === status) ?? [];
  const rows = matching(tab);
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / 10)));

  return (
    <>
      <div className="head">
        <div>
          <h1>{t('Orders')}</h1>
          <p>{t('Confirm, ship and deliver customer orders')}</p>
        </div>
        <button className="light" onClick={reload}>{t('Refresh')}</button>
      </div>
      {message && <p className="error">{message}</p>}
      <div className="bar">
        <div className="tools">
          {TABS.map((status) => (
            <button key={status} className={status === tab ? 'tab on' : 'tab'} style={{ textTransform: 'capitalize' }} onClick={() => { setTab(status); setPage(1); }}>
              {t(status)} ({matching(status).length})
            </button>
          ))}
        </div>
      </div>
      <OrdersTable orders={data && rows.slice((current - 1) * 10, current * 10)} busy={busy} run={run} />
      <Pager page={current} pageSize={10} total={rows.length} onChange={setPage} />
    </>
  );
}
