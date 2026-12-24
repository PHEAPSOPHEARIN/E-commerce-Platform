'use client';

import { type FormEvent, useCallback, useState } from 'react';
import type { AccessRole, Page, Permission, User } from '../../../../packages/shared/types';
import { t } from '../../i18n';
import { api, useStore } from '../../lib';
import { useLoad } from '../use-load';

const PERMISSIONS: [Permission, string][] = [
  ['products', 'Products'],
  ['categories', 'Categories'],
  ['brands', 'Brands'],
  ['promotions', 'Promotions'],
  ['orders', 'Orders'],
];

export default function RolesAdmin() {
  const { user: me } = useStore();
  const [page, setPage] = useState(1);
  // undefined: form closed, null: new role.
  const [editing, setEditing] = useState<AccessRole | null>();

  const load = useCallback(async () => {
    const [roles, users] = await Promise.all([api<AccessRole[]>('/roles'), api<Page<User>>(`/users?page=${page}&pageSize=10`)]);
    return { roles, users };
  }, [page]);
  const { data, message, busy, run } = useLoad(load);
  const pages = data ? Math.max(1, Math.ceil(data.users.total / data.users.pageSize)) : 1;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = { name: form.get('name'), permissions: form.getAll('permissions') };
    const saved = await run(() => (editing ? api(`/roles/${editing.id}`, 'PUT', body) : api('/roles', 'POST', body)));
    if (saved) setEditing(undefined);
  }

  function remove(role: AccessRole) {
    if (confirm(t('Delete the role "{name}"?', { name: role.name }))) run(() => api(`/roles/${role.id}`, 'DELETE'));
  }

  // The choice is "customer", "admin", or the id of a staff role.
  function give(user: User, choice: string) {
    const body = choice === 'customer' || choice === 'admin' ? { role: choice } : { role: 'staff', roleId: Number(choice) };
    const label = data?.roles.find((r) => String(r.id) === choice)?.name ?? choice;
    if (confirm(t('Change {name} to "{role}"?', { name: user.name, role: t(label) }))) run(() => api(`/users/${user.id}/role`, 'PATCH', body));
  }

  return (
    <>
      <div className="row">
        <h1>{t('Roles & Permissions')}</h1>
        <button onClick={() => setEditing(null)}>{t('Add role')}</button>
      </div>
      <p className="muted">{t('An admin can do everything. A staff role can manage only the pages you tick.')}</p>
      {message && <p className="error">{message}</p>}

      {editing !== undefined && (
        <form className="box fields" onSubmit={save} key={editing?.id ?? 'new'}>
          <label className="wide">{t('Role name')}<input name="name" required maxLength={50} defaultValue={editing?.name} /></label>
          {PERMISSIONS.map(([value, label]) => (
            <label className="check" key={value}>
              <input name="permissions" type="checkbox" value={value} defaultChecked={editing?.permissions.includes(value)} /> {t(label)}
            </label>
          ))}
          <div className="wide actions">
            <button disabled={busy}>{t(editing ? 'Save changes' : 'Add role')}</button>
            <button type="button" className="light" onClick={() => setEditing(undefined)}>{t('Close')}</button>
          </div>
        </form>
      )}

      <div className="table">
        <table>
          <thead>
            <tr><th>{t('Role')}</th><th>{t('Can manage')}</th><th>{t('Actions')}</th></tr>
          </thead>
          <tbody>
            {data?.roles.map((role) => (
              <tr key={role.id}>
                <td>{t(role.name)}</td>
                <td>{PERMISSIONS.filter(([value]) => role.permissions.includes(value)).map(([, label]) => t(label)).join(', ') || t('Nothing')}</td>
                <td>
                  <button className="light" onClick={() => setEditing(role)}>{t('Edit')}</button>
                  <button className="light" disabled={busy} onClick={() => remove(role)}>{t('Delete')}</button>
                </td>
              </tr>
            ))}
            {data?.roles.length === 0 && <tr><td colSpan={3} className="muted">{t('No staff roles yet.')}</td></tr>}
          </tbody>
        </table>
      </div>

      <h2>{t('Users')}</h2>
      <div className="table">
        <table>
          <thead>
            <tr><th>{t('Name')}</th><th>{t('Email')}</th><th>{t('Role')}</th></tr>
          </thead>
          <tbody>
            {data?.users.items.map((user) => (
              <tr key={user.id}>
                <td>{user.name}</td>
                <td>{user.email}</td>
                <td>
                  <select
                    aria-label={t('Role of {name}', { name: user.name })}
                    disabled={busy || user.id === me?.id}
                    value={user.role === 'staff' ? String(user.staffRole?.id) : user.role}
                    onChange={(e) => give(user, e.target.value)}
                  >
                    <option value="customer">{t('Customer')}</option>
                    <option value="admin">{t('Admin')}</option>
                    {data.roles.map((role) => <option key={role.id} value={role.id}>{t(role.name)}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="row" style={{ justifyContent: 'center', marginTop: 16 }}>
          <button className="light" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('Previous')}</button>
          <span>{t('Page {page} of {pages}', { page, pages })}</span>
          <button className="light" disabled={page >= pages} onClick={() => setPage(page + 1)}>{t('Next')}</button>
        </div>
      )}
    </>
  );
}
