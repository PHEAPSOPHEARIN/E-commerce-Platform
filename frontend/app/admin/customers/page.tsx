'use client';

import { useCallback, useState } from 'react';
import type { Order, Role, User } from '../../../../packages/shared/types';
import { date, t } from '../../i18n';
import { api, money, useStore } from '../../lib';
import { fetchAll, Pager } from '../ui';
import { useLoad } from '../use-load';

export default function CustomersAdmin() {
  const { user: me } = useStore();
  const [page, setPage] = useState(1);
  const load = useCallback(async () => {
    const [users, orders] = await Promise.all([fetchAll<User>('/users'), fetchAll<Order>('/orders')]);
    return users.map((user) => {
      const own = orders.filter((o) => o.user?.id === user.id && ['paid', 'shipped', 'delivered'].includes(o.status));
      return { ...user, orders: own.length, spent: own.reduce((sum, order) => sum + order.totalCents, 0) };
    });
  }, []);
  const { data, message, busy, run } = useLoad(load);

  function give(user: User, role: Role) {
    if (confirm(t('Change {name} to "{role}"?', { name: user.name, role: t(role) }))) {
      run(() => api(`/users/${user.id}/role`, 'PATCH', { role }));
    }
  }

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
            <tr><th>{t('Name')}</th><th>{t('Email')}</th><th>{t('Joined')}</th><th>{t('Paid orders')}</th><th>{t('Spent')}</th><th>{t('Role')}</th></tr>
          </thead>
          <tbody>
            {data?.slice((page - 1) * 10, page * 10).map((user) => (
              <tr key={user.id}>
                <td>{user.name}</td>
                <td>{user.email}</td>
                <td>{date(user.createdAt)}</td>
                <td>{user.orders}</td>
                <td>{money(user.spent)}</td>
                <td>
                  <select
                    aria-label={t('Role of {name}', { name: user.name })}
                    disabled={busy || user.id === me?.id}
                    value={user.role}
                    onChange={(e) => give(user, e.target.value as Role)}
                  >
                    <option value="customer">{t('Customer')}</option>
                    <option value="admin">{t('Admin')}</option>
                  </select>
                </td>
              </tr>
            ))}
            {data?.length === 0 && <tr><td colSpan={6} className="muted">{t('No customers yet.')}</td></tr>}
          </tbody>
        </table>
      </div>
      <Pager page={page} pageSize={10} total={data?.length ?? 0} onChange={setPage} />
    </>
  );
}
