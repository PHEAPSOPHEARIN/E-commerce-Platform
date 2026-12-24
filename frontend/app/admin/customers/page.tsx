'use client';

import { type FormEvent, useCallback, useState } from 'react';
import type { Order, Role, User } from '../../../../packages/shared/types';
import { date, t } from '../../i18n';
import { api, money, useStore } from '../../lib';
import { fetchAll, Pager } from '../ui';
import { useLoad } from '../use-load';

export default function CustomersAdmin() {
  const { user: me } = useStore();
  const [page, setPage] = useState(1);
  // undefined: form closed, null: new user.
  const [editing, setEditing] = useState<User | null>();
  const master = me?.role === 'master';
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

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    // An empty password keeps the old one.
    if (!body.password) delete body.password;
    const saved = await run(() => (editing ? api(`/users/${editing.id}`, 'PATCH', body) : api('/users', 'POST', body)));
    if (saved) setEditing(undefined);
  }

  function block(user: User) {
    const question = user.blocked ? 'Unblock "{name}"?' : 'Block "{name}"?';
    if (confirm(t(question, { name: user.name }))) run(() => api(`/users/${user.id}/block`, 'PATCH', { blocked: !user.blocked }));
  }

  function remove(user: User) {
    if (confirm(t('Delete "{name}"?', { name: user.name }))) run(() => api(`/users/${user.id}`, 'DELETE'));
  }

  return (
    <>
      <div className="head">
        <div>
          <h1>{t('Users')}</h1>
          <p>{t('Who shops with you and what they have ordered')}</p>
        </div>
      </div>
      {master && <button onClick={() => setEditing(null)}>{t('Add user')}</button>}
      {message && <p className="error">{message}</p>}

      {editing !== undefined && (
        <form className="box fields" onSubmit={save} key={editing?.id ?? 'new'}>
          <label>{t('Name')}<input name="name" required autoFocus maxLength={100} defaultValue={editing?.name} /></label>
          <label>{t('Email')}<input name="email" type="email" required defaultValue={editing?.email} /></label>
          <label>{t(editing ? 'New password (empty keeps the old one)' : 'Password (8+ characters)')}
            <input name="password" type="password" autoComplete="new-password" required={!editing} minLength={8} maxLength={72} />
          </label>
          {!editing && (
            <label>{t('Role')}
              <select name="role" defaultValue="customer">
                <option value="customer">{t('Customer')}</option>
                <option value="admin">{t('Admin')}</option>
                <option value="master">{t('Master')}</option>
              </select>
            </label>
          )}
          <div className="wide actions">
            <button disabled={busy}>{t(editing ? 'Save changes' : 'Add user')}</button>
            <button type="button" className="light" onClick={() => setEditing(undefined)}>{t('Close')}</button>
          </div>
        </form>
      )}
      <div className="table">
        <table>
          <thead>
            <tr><th>{t('Name')}</th><th>{t('Email')}</th><th>{t('Joined')}</th><th>{t('Paid orders')}</th><th>{t('Spent')}</th><th>{t('Role')}</th>{master && <th>{t('Actions')}</th>}</tr>
          </thead>
          <tbody>
            {data?.slice((page - 1) * 10, page * 10).map((user) => (
              <tr key={user.id}>
                <td>{user.name}{user.blocked && <small className="error"> ({t('Blocked')})</small>}</td>
                <td>{user.email}</td>
                <td>{date(user.createdAt)}</td>
                <td>{user.orders}</td>
                <td>{money(user.spent)}</td>
                <td>
                  <select
                    aria-label={t('Role of {name}', { name: user.name })}
                    disabled={busy || user.id === me?.id || me?.role !== 'master'}
                    value={user.role}
                    onChange={(e) => give(user, e.target.value as Role)}
                  >
                    {user.role === 'shop' ? <option value="shop">{t('Shop')}</option> : <option value="customer">{t('Customer')}</option>}
                    <option value="admin">{t('Admin')}</option>
                    <option value="master">{t('Master')}</option>
                  </select>
                </td>
                {master && (
                  <td>
                    <button className="light" onClick={() => setEditing(user)}>{t('Edit')}</button>
                    {user.id !== me?.id && (
                      <>
                        <button className="light" disabled={busy} onClick={() => block(user)}>{t(user.blocked ? 'Unblock' : 'Block')}</button>
                        <button className="light" disabled={busy} onClick={() => remove(user)}>{t('Delete')}</button>
                      </>
                    )}
                  </td>
                )}
              </tr>
            ))}
            {data?.length === 0 && <tr><td colSpan={7} className="muted">{t('No customers yet.')}</td></tr>}
          </tbody>
        </table>
      </div>
      <Pager page={page} pageSize={10} total={data?.length ?? 0} onChange={setPage} />
    </>
  );
}
