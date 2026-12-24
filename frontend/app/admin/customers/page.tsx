'use client';

import { useCallback, useState } from 'react';
import type { Order, User } from '../../../../packages/shared/types';
import { date, t } from '../../i18n';
import { money } from '../../lib';
import { fetchAll, Pager } from '../ui';
import { useLoad } from '../use-load';

export default function CustomersAdmin() {
  const [page, setPage] = useState(1);
  const load = useCallback(async () => {
    const [users, orders] = await Promise.all([fetchAll<User>('/users'), fetchAll<Order & { userId: number }>('/orders')]);
    return users
      .filter((user) => user.role === 'customer')
      .map((user) => {
        const own = orders.filter((order) => order.userId === user.id && order.status !== 'cancelled');
        return { ...user, orders: own.length, spent: own.reduce((sum, order) => sum + order.totalCents, 0) };
      });
  }, []);
  const { data, message } = useLoad(load);

  return (
    <>
      <div className="head">
        <div>
          <h1>{t('Customers')}</h1>
          <p>{t('Who shops with you and what they have ordered')}</p>
        </div>
      </div>
      {message && <p className="error">{message}</p>}
      <div className="table">
        <table>
          <thead>
            <tr><th>{t('Name')}</th><th>{t('Email')}</th><th>{t('Joined')}</th><th>{t('Orders')}</th><th>{t('Spent')}</th></tr>
          </thead>
          <tbody>
            {data?.slice((page - 1) * 10, page * 10).map((user) => (
              <tr key={user.id}>
                <td>{user.name}</td>
                <td>{user.email}</td>
                <td>{date(user.createdAt)}</td>
                <td>{user.orders}</td>
                <td>{money(user.spent)}</td>
              </tr>
            ))}
            {data?.length === 0 && <tr><td colSpan={5} className="muted">{t('No customers yet.')}</td></tr>}
          </tbody>
        </table>
      </div>
      <Pager page={page} pageSize={10} total={data?.length ?? 0} onChange={setPage} />
    </>
  );
}
