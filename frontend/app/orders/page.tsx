'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Order, Page } from '../../../packages/shared/types';
import { date, t } from '../i18n';
import { api, money, useStore } from '../lib';

export default function OrdersPage() {
  const { user, ready } = useStore();
  const [orders, setOrders] = useState<Order[]>();
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (user) api<Page<Order>>('/orders/mine').then((found) => setOrders(found.items)).catch((e) => setMessage(e.message));
  }, [user]);

  if (!ready) return null;
  if (!user) return <><h1>{t('My orders')}</h1><Link className="button" href="/login">{t('Log in to see your orders')}</Link></>;
  return (
    <>
      <h1>{t('My orders')}</h1>
      {message && <p className="error">{message}</p>}
      {orders?.length === 0 && <p className="muted">{t('No orders yet.')}</p>}
      {orders?.map((order) => (
        <div className="box row" key={order.id}>
          <div>
            <strong>{t('Order #{id}', { id: order.id })}</strong> · {t(order.status)}
            <div className="muted">
              {date(order.createdAt)} · {order.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')}
            </div>
          </div>
          <span className="price">{money(order.totalCents)}</span>
        </div>
      ))}
    </>
  );
}
