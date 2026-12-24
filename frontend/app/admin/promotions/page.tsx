'use client';

import { type FormEvent, useCallback, useState } from 'react';
import type { Named, Promotion } from '../../../../packages/shared/types';
import { date, t } from '../../i18n';
import { api } from '../../lib';
import { useLoad } from '../use-load';

// Date inputs use the local day as YYYY-MM-DD.
const day = (value: string | null) => (value ? new Date(value).toLocaleDateString('en-CA') : '');

function state(promo: Promotion) {
  if (!promo.active) return 'off';
  if (promo.startsAt && new Date(promo.startsAt) > new Date()) return 'scheduled';
  if (promo.endsAt && new Date(promo.endsAt) < new Date()) return 'ended';
  return 'running';
}
const COLOR: Record<string, string> = { running: 'delivered', scheduled: 'confirmed', ended: 'cancelled', off: 'pending' };

export default function PromotionsAdmin() {
  // undefined: form closed, null: new promotion.
  const [editing, setEditing] = useState<Promotion | null>();

  const load = useCallback(async () => {
    const [promotions, categories, brands] = await Promise.all([
      api<Promotion[]>('/promotions'),
      api<Named[]>('/categories'),
      api<Named[]>('/brands'),
    ]);
    return { promotions, categories, brands };
  }, []);
  const { data, message, busy, run } = useLoad(load);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    const body = {
      name: form.name,
      percent: Number(form.percent),
      category: form.category || null,
      brand: form.brand || null,
      startsAt: form.starts ? new Date(`${form.starts}T00:00:00`).toISOString() : null,
      endsAt: form.ends ? new Date(`${form.ends}T23:59:59`).toISOString() : null,
      active: form.active === 'on',
    };
    const saved = await run(() =>
      editing ? api(`/promotions/${editing.id}`, 'PUT', body) : api('/promotions', 'POST', body),
    );
    if (saved) setEditing(undefined);
  }

  function remove(promo: Promotion) {
    if (confirm(t('Delete "{name}"?', { name: promo.name }))) run(() => api(`/promotions/${promo.id}`, 'DELETE'));
  }

  return (
    <>
      <div className="row">
        <h1>{t('Promotions')}</h1>
        <button onClick={() => setEditing(null)}>{t('Add promotion')}</button>
      </div>
      <p className="muted">{t('A running promotion lowers prices in the shop. If two match a product, the one with the higher priority is used, then the bigger one.')}</p>
      {message && <p className="error">{message}</p>}

      {editing !== undefined && data && (
        <form className="box fields" onSubmit={save} key={editing?.id ?? 'new'}>
          <label>{t('Name')}<input name="name" required maxLength={100} defaultValue={editing?.name} /></label>
          <label>{t('Discount (%)')}<input name="percent" type="number" required min="1" max="90" step="1" defaultValue={editing?.percent ?? 10} /></label>
          <label>{t('Category')}
            <select name="category" defaultValue={editing?.category ?? ''}>
              <option value="">{t('All categories')}</option>
              {data.categories.map((c) => <option key={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label>{t('Brand')}
            <select name="brand" defaultValue={editing?.brand ?? ''}>
              <option value="">{t('All brands')}</option>
              {data.brands.map((b) => <option key={b.id}>{b.name}</option>)}
            </select>
          </label>
          <label>{t('Start date (optional)')}<input name="starts" type="date" defaultValue={day(editing?.startsAt ?? null)} /></label>
          <label>{t('End date (optional)')}<input name="ends" type="date" defaultValue={day(editing?.endsAt ?? null)} /></label>
          <label className="check wide"><input name="active" type="checkbox" defaultChecked={editing?.active ?? true} /> {t('Turned on')}</label>
          <div className="wide actions">
            <button disabled={busy}>{t(editing ? 'Save changes' : 'Add promotion')}</button>
            <button type="button" className="light" onClick={() => setEditing(undefined)}>{t('Close')}</button>
          </div>
        </form>
      )}

      <div className="table">
        <table>
          <thead>
            <tr><th>{t('Name')}</th><th>{t('Discount')}</th><th>{t('Applies to')}</th><th>{t('Dates')}</th><th>{t('Status')}</th><th>{t('Actions')}</th></tr>
          </thead>
          <tbody>
            {data?.promotions.map((promo) => (
              <tr key={promo.id}>
                <td>{promo.name}</td>
                <td>{promo.percent}%</td>
                <td>{promo.appliesTo === 'specific_products' ? t('{count} chosen products', { count: promo.productCount }) : [promo.category, promo.brand].filter(Boolean).join(' + ') || t('All products')}</td>
                <td>{promo.startsAt ? date(promo.startsAt) : t('now')} → {promo.endsAt ? date(promo.endsAt) : t('no end')}</td>
                <td><span className={`badge ${COLOR[state(promo)]}`}>{t(state(promo))}</span></td>
                <td>
                  <button className="light" onClick={() => setEditing(promo)}>{t('Edit')}</button>
                  <button className="light" disabled={busy} onClick={() => remove(promo)}>{t('Delete')}</button>
                </td>
              </tr>
            ))}
            {data?.promotions.length === 0 && <tr><td colSpan={6} className="muted">{t('No promotions yet.')}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
