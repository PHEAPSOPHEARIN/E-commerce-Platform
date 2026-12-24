'use client';

import { type FormEvent, useCallback } from 'react';
import type { Named } from '../../../packages/shared/types';
import { t } from '../i18n';
import { api } from '../lib';
import { useLoad } from './use-load';

/** The Categories and Brands pages: a list of names to add, rename and delete. */
export function NamesPage({ title, one, path }: { title: string; one: string; path: string }) {
  const load = useCallback(() => api<Named[]>(path), [path]);
  const { data, message, busy, run } = useLoad(load);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = String(new FormData(form).get('name'));
    if (await run(() => api(path, 'POST', { name }))) form.reset();
  }

  function rename(row: Named) {
    const name = prompt(t('New name for "{name}"', { name: row.name }), row.name)?.trim();
    if (name && name !== row.name) run(() => api(`${path}/${row.id}`, 'PATCH', { name }));
  }

  function remove(row: Named) {
    if (confirm(t('Delete "{name}"?', { name: row.name }))) run(() => api(`${path}/${row.id}`, 'DELETE'));
  }

  return (
    <>
      <h1>{t(title)}</h1>
      {message && <p className="error">{message}</p>}
      <form className="add" onSubmit={add}>
        <input name="name" required maxLength={100} placeholder={t(`New ${one} name`)} aria-label={t(`New ${one} name`)} />
        <button disabled={busy}>{t(`Add ${one}`)}</button>
      </form>
      <div className="table">
        <table>
          <thead>
            <tr><th>{t('Name')}</th><th>{t('Products')}</th><th>{t('Actions')}</th></tr>
          </thead>
          <tbody>
            {data?.map((row) => (
              <tr key={row.id}>
                <td>{row.name}</td>
                <td>{row.productCount}</td>
                <td>
                  <button className="light" disabled={busy} onClick={() => rename(row)}>{t('Rename')}</button>
                  <button className="light" disabled={busy || row.productCount > 0} title={row.productCount ? t('Still used by products') : ''} onClick={() => remove(row)}>{t('Delete')}</button>
                </td>
              </tr>
            ))}
            {data?.length === 0 && <tr><td colSpan={3} className="muted">{t('Nothing here yet.')}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
