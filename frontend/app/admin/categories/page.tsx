'use client';

import { type FormEvent, useCallback, useState } from 'react';
import type { Category } from '../../../../packages/shared/types';
import { t } from '../../i18n';
import { api } from '../../lib';
import { useLoad } from '../use-load';

export default function CategoriesAdmin() {
  // undefined: form closed, null: new category.
  const [editing, setEditing] = useState<Category | null>();
  const load = useCallback(() => api<Category[]>('/categories'), []);
  const { data, message, busy, run } = useLoad(load);
  const name = (id: string | null) => data?.find((c) => c.id === id)?.name ?? '—';

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = { name: form.get('name'), parentId: form.get('parentId') || null };
    const saved = await run(() =>
      editing ? api(`/categories/${editing.id}`, 'PATCH', body) : api('/categories', 'POST', body),
    );
    if (saved) setEditing(undefined);
  }

  function remove(category: Category) {
    if (confirm(t('Delete "{name}"?', { name: category.name }))) run(() => api(`/categories/${category.id}`, 'DELETE'));
  }

  return (
    <>
      <div className="row">
        <h1>{t('Categories')}</h1>
        <button onClick={() => setEditing(null)}>{t('Add category')}</button>
      </div>
      {message && <p className="error">{message}</p>}

      {editing !== undefined && data && (
        <form className="box fields" onSubmit={save} key={editing?.id ?? 'new'}>
          <label>{t('Name')}<input name="name" required autoFocus maxLength={100} defaultValue={editing?.name} /></label>
          <label>{t('Inside')}
            <select name="parentId" defaultValue={editing?.parentId ?? ''}>
              <option value="">{t('Nothing (top level)')}</option>
              {data.filter((c) => c.id !== editing?.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <div className="wide actions">
            <button disabled={busy}>{t(editing ? 'Save changes' : 'Add category')}</button>
            <button type="button" className="light" onClick={() => setEditing(undefined)}>{t('Close')}</button>
          </div>
        </form>
      )}

      <div className="table">
        <table>
          <thead>
            <tr><th>{t('Name')}</th><th>{t('Inside')}</th><th>{t('Products')}</th><th>{t('Actions')}</th></tr>
          </thead>
          <tbody>
            {data?.map((category) => (
              <tr key={category.id}>
                <td>{category.name}</td>
                <td>{name(category.parentId)}</td>
                <td>{category.productCount}</td>
                <td>
                  <button className="light" onClick={() => setEditing(category)}>{t('Edit')}</button>
                  <button className="light" disabled={busy} onClick={() => remove(category)}>{t('Delete')}</button>
                </td>
              </tr>
            ))}
            {data?.length === 0 && <tr><td colSpan={4} className="muted">{t('Nothing here yet.')}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
