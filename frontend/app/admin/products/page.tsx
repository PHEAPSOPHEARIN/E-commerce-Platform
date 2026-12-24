'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { type FormEvent, type MouseEvent, Suspense, useCallback, useEffect, useState } from 'react';
import type { Named, Product, ProductSales } from '../../../../packages/shared/types';
import { Icon } from '../../icons';
import { t } from '../../i18n';
import { api, money, useStore } from '../../lib';
import { fetchAll, Pager, Stats } from '../ui';
import { useLoad } from '../use-load';

const LOW = 10;
const PAGE_SIZE = 10;
const TABS = [
  ['all', 'All Products', () => true],
  ['in', 'In Stock', (p: Product) => p.stock > 0],
  ['out', 'Out of Stock', (p: Product) => p.stock === 0],
  ['low', 'Low Stock', (p: Product) => p.stock > 0 && p.stock <= LOW],
] as const;
const COLUMNS = [
  ['price', 'Price'],
  ['category', 'Category'],
  ['units', 'Sales'],
  ['revenue', 'Revenue'],
  ['stock', 'Stock'],
  ['status', 'Status'],
] as const;
type Column = (typeof COLUMNS)[number][0];
type SortKey = 'id' | 'name' | Exclude<Column, 'status'>;
type Row = Product & { units: number; revenue: number };

const SORTS: [string, string][] = [
  ['id:-1', 'Newest'],
  ['name:1', 'Name A–Z'],
  ['price:1', 'Price: low to high'],
  ['price:-1', 'Price: high to low'],
  ['stock:1', 'Stock: lowest first'],
  ['units:-1', 'Best selling'],
];

const value = (row: Row, key: SortKey) => (key === 'price' ? (row.salePriceCents ?? row.priceCents) : row[key]);
const change = (now: number, before: number) => (before ? Math.round(((now - before) / before) * 100) : null);

function Status({ stock }: { stock: number }) {
  if (!stock) return <span className="pill out">{t('Out of Stock')}</span>;
  return stock <= LOW ? <span className="pill low">{t('Low Stock')}</span> : <span className="pill">{t('In Stock')}</span>;
}

function Thumb({ product }: { product: Product }) {
  return product.imageUrl ? <img className="thumb" src={product.imageUrl} alt="" /> : <span className="thumb">{product.name[0]}</span>;
}

// Spreadsheets run cells that start with these characters as formulas.
const cell = (text: string | number) => `"${String(text).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;

function download(rows: Row[], withSales: boolean) {
  const lines = [
    ['ID', 'Product', 'Category', 'Brand', 'Price', 'Stock', ...(withSales ? ['Sales', 'Revenue'] : [])],
    ...rows.map((r) => [r.id, r.name, r.category, r.brand ?? '', (value(r, 'price') as number) / 100, r.stock, ...(withSales ? [r.units, r.revenue / 100] : [])]),
  ];
  const url = URL.createObjectURL(new Blob(['\ufeff' + lines.map((l) => l.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
  Object.assign(document.createElement('a'), { href: url, download: 'products.csv' }).click();
  URL.revokeObjectURL(url);
}

function Products() {
  const { user } = useStore();
  const router = useRouter();
  const search = useSearchParams().get('search') ?? '';
  const seesSales = user?.role === 'admin' || !!user?.staffRole?.permissions.includes('orders');

  const [tab, setTab] = useState<(typeof TABS)[number][0]>('all');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState<[SortKey, number]>(['id', -1]);
  const [page, setPage] = useState(1);
  const [grid, setGrid] = useState(false);
  const [showStats, setShowStats] = useState(true);
  const [hidden, setHidden] = useState<Column[]>([]);
  const [picked, setPicked] = useState<number[]>([]);
  // undefined: form closed, null: new product.
  const [editing, setEditing] = useState<Product | null>();

  const load = useCallback(async () => {
    const [products, categories, brands, sales] = await Promise.all([
      fetchAll<Product>('/products'),
      api<Named[]>('/categories'),
      api<Named[]>('/brands'),
      seesSales ? api<ProductSales>('/orders/product-sales') : null,
    ]);
    return { products, categories, brands, sales };
  }, [seesSales]);
  const { data, message, busy, run } = useLoad(load);
  useEffect(() => setPage(1), [search, tab, category, sort]);

  const sold = new Map(data?.sales?.products.map((s) => [s.productId, s]));
  const all: Row[] = (data?.products ?? []).map((p) => ({ ...p, units: sold.get(p.id)?.units ?? 0, revenue: sold.get(p.id)?.revenueCents ?? 0 }));
  const term = search.toLowerCase();
  const matching = all.filter(
    (p) => (!category || p.category === category) && (!term || `${p.name} ${p.description}`.toLowerCase().includes(term)),
  );
  const [key, direction] = sort;
  const rows = matching.filter(TABS.find(([id]) => id === tab)![2]).sort((a, b) => {
    const x = value(a, key) ?? '';
    const y = value(b, key) ?? '';
    return (typeof x === 'string' ? x.localeCompare(String(y)) : x - (y as number)) * direction;
  });
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / PAGE_SIZE)));
  const shown = rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const chosen = all.filter((p) => picked.includes(p.id));
  const columns = COLUMNS.filter(([id]) => !hidden.includes(id) && (seesSales || (id !== 'units' && id !== 'revenue')));
  const pageChosen = shown.length > 0 && shown.every((p) => picked.includes(p.id));

  // Totals for the cards. Months are counted in UTC, like the API does.
  const months = data?.sales?.months ?? [];
  const today = new Date();
  const monthKey = (back: number) => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - back, 1)).toISOString().slice(0, 7);
  const inMonth = (back: number) => months.find((m) => m.month === monthKey(back)) ?? { units: 0, revenueCents: 0 };
  const units = months.reduce((sum, m) => sum + m.units, 0);
  const revenue = months.reduce((sum, m) => sum + m.revenueCents, 0);
  const span = months.length
    ? (today.getUTCFullYear() - Number(months[0].month.slice(0, 4))) * 12 + today.getUTCMonth() + 2 - Number(months[0].month.slice(5))
    : 0;
  const added = all.filter((p) => p.createdAt.slice(0, 7) === monthKey(0)).length;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    const body = {
      name: form.name,
      description: form.description,
      category: form.category,
      brand: form.brand || null,
      priceCents: Math.round(Number(form.price) * 100),
      stock: Number(form.stock),
      imageUrl: form.imageUrl || null,
    };
    const saved = await run(() =>
      editing ? api(`/products/${editing.id}`, 'PATCH', body) : api('/products', 'POST', body),
    );
    if (saved) setEditing(undefined);
  }

  async function remove(products: Product[]) {
    const what = products.length === 1 ? `"${products[0].name}"` : t('{count} products', { count: products.length });
    if (!confirm(t('Delete {what}?', { what }))) return;
    await run(async () => {
      for (const product of products) await api(`/products/${product.id}`, 'DELETE');
    });
    setPicked([]);
  }

  const pick = (id: number) => setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  const close = (event: MouseEvent) => event.currentTarget.closest('details')?.removeAttribute('open');
  const header = (id: SortKey, label: string) => (
    <button onClick={() => setSort([id, key === id ? -direction : 1])}>
      {label} <span aria-hidden>{key === id ? (direction > 0 ? '↑' : '↓') : '↕'}</span>
    </button>
  );
  const actions = (product: Product) => (
    <details className="drop">
      <summary aria-label={t('Actions for {name}', { name: product.name })}>•••</summary>
      <div>
        <button onClick={(e) => { close(e); setEditing(product); }}>{t('Edit')}</button>
        <Link href={`/product/${product.id}`}>{t('View in shop')}</Link>
        <button disabled={busy} onClick={(e) => { close(e); remove([product]); }}>{t('Delete')}</button>
      </div>
    </details>
  );
  const price = (p: Product) =>
    p.salePriceCents === null ? money(p.priceCents) : <>{money(p.salePriceCents)} <s className="muted">{money(p.priceCents)}</s></>;

  return (
    <>
      <div className="head">
        <div>
          <h1>{t('Product')}</h1>
          <p>{t('Manage your products, track inventory, and grow your store')}</p>
        </div>
        <div className="tools">
          <details className="drop">
            <summary className="light"><Icon name="sliders" size={16} />{t('Customize View')}</summary>
            <div>
              {COLUMNS.filter(([id]) => seesSales || (id !== 'units' && id !== 'revenue')).map(([id, label]) => (
                <label key={id}>
                  <input type="checkbox" checked={!hidden.includes(id)} onChange={() => setHidden((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]))} />
                  {t(label)}
                </label>
              ))}
            </div>
          </details>
          <button className="light" disabled={!rows.length} onClick={() => download(chosen.length ? chosen : rows, seesSales)}>
            <Icon name="download" size={16} />{t('Export')}{chosen.length ? ` (${chosen.length})` : ''}
          </button>
          <button onClick={() => setEditing(null)}><Icon name="plus" size={16} />{t('Add New Product')}</button>
        </div>
      </div>
      {message && <p className="error">{message}</p>}

      {showStats && data && (
        <Stats
          cards={[
            { label: t('Total Products'), value: all.length, icon: 'box', tone: 'orange', note: t('in the shop'), change: added ? t('↑ {count} this month', { count: added }) : null },
            ...(data.sales
              ? [
                  { label: t('Product Revenue'), value: money(revenue), icon: 'chart' as const, tone: 'blue' as const, note: t('this month vs last'), change: change(inMonth(0).revenueCents, inMonth(1).revenueCents) },
                  { label: t('Products Sold'), value: units, icon: 'tag' as const, tone: 'purple' as const, note: t('this month vs last'), change: change(inMonth(0).units, inMonth(1).units) },
                  { label: t('Avg Monthly Sales'), value: span ? Math.round(units / span) : 0, icon: 'money' as const, tone: 'amber' as const, note: t('units, over {count} months', { count: span }) },
                ]
              : []),
          ]}
        />
      )}

      <div className="bar">
        <div className="tools">
          {TABS.map(([id, label, test]) => (
            <button key={id} className={id === tab ? 'tab on' : 'tab'} aria-pressed={id === tab} onClick={() => setTab(id)}>
              {t(label)} ({matching.filter(test).length})
            </button>
          ))}
          {search && <button className="tab on" onClick={() => router.push('/admin/products')}>{t('Search: {search} ✕', { search })}</button>}
        </div>
        <div className="tools">
          <label className="pick">
            <Icon name="dashboard" size={16} />
            <select aria-label={t('View')} value={grid ? 'grid' : 'table'} onChange={(e) => setGrid(e.target.value === 'grid')}>
              <option value="table">{t('Table View')}</option>
              <option value="grid">{t('Grid View')}</option>
            </select>
          </label>
          <label className="pick">
            <Icon name="filter" size={16} />
            <select aria-label={t('Filter by category')} value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">{t('All categories')}</option>
              {data?.categories.map((c) => <option key={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="pick">
            <Icon name="sort" size={16} />
            <select aria-label={t('Sort')} value={`${key}:${direction}`} onChange={(e) => { const [k, d] = e.target.value.split(':'); setSort([k as SortKey, Number(d)]); }}>
              {!SORTS.some(([v]) => v === `${key}:${direction}`) && <option value={`${key}:${direction}`}>{t('By column')}</option>}
              {SORTS.filter(([v]) => seesSales || !v.startsWith('units')).map(([v, label]) => <option key={v} value={v}>{t(label)}</option>)}
            </select>
          </label>
          <label className="switch">{t('Show Statistics')}<input type="checkbox" checked={showStats} onChange={(e) => setShowStats(e.target.checked)} /></label>
          {!!chosen.length && <button className="light" disabled={busy} onClick={() => remove(chosen)}>{t('Delete ({count})', { count: chosen.length })}</button>}
        </div>
      </div>

      {grid ? (
        <div className="tiles">
          {shown.map((p) => (
            <div className="tile" key={p.id}>
              <Thumb product={p} />
              <strong>{p.name}</strong>
              <span>{price(p)}</span>
              <span className="muted">{t('{count} pcs', { count: p.stock })}{seesSales ? ` · ${t('{count} sold', { count: p.units })}` : ''}</span>
              <div className="bar" style={{ width: '100%', margin: 0 }}><Status stock={p.stock} />{actions(p)}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className="table">
          <table>
            <thead>
              <tr>
                <th><input type="checkbox" aria-label={t('Select all on this page')} checked={pageChosen} onChange={() => setPicked((list) => (pageChosen ? list.filter((id) => !shown.some((p) => p.id === id)) : [...new Set([...list, ...shown.map((p) => p.id)])]))} /></th>
                <th>{header('name', t('Product'))}</th>
                {columns.map(([id, label]) => <th key={id}>{id === 'status' ? t(label) : header(id, t(label))}</th>)}
                <th>{t('Action')}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id} className={picked.includes(p.id) ? 'picked' : ''}>
                  <td><input type="checkbox" aria-label={t('Select {name}', { name: p.name })} checked={picked.includes(p.id)} onChange={() => pick(p.id)} /></td>
                  <td><span className="product-cell"><Thumb product={p} />{p.name}</span></td>
                  {columns.map(([id]) => (
                    <td key={id}>
                      {id === 'price' && price(p)}
                      {id === 'category' && p.category}
                      {id === 'units' && t('{count} pcs', { count: p.units })}
                      {id === 'revenue' && money(p.revenue)}
                      {id === 'stock' && t('{count} pcs', { count: p.stock })}
                      {id === 'status' && <Status stock={p.stock} />}
                    </td>
                  ))}
                  <td>{actions(p)}</td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={columns.length + 3} className="muted">{t(data ? 'No products found.' : 'Loading…')}</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={current} pageSize={PAGE_SIZE} total={rows.length} onChange={setPage} />

      {editing !== undefined && data && (
        <div className="modal">
          <form className="box fields" onSubmit={save} key={editing?.id ?? 'new'}>
            <h2 className="wide">{t(editing ? 'Edit product' : 'New product')}</h2>
            <label>{t('Name')}<input name="name" required autoFocus maxLength={200} defaultValue={editing?.name} /></label>
            <label>{t('Category')}
              <select name="category" required defaultValue={editing?.category ?? ''}>
                <option value="" disabled>{t('Choose…')}</option>
                {data.categories.map((c) => <option key={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label>{t('Brand')}
              <select name="brand" defaultValue={editing?.brand ?? ''}>
                <option value="">{t('No brand')}</option>
                {data.brands.map((b) => <option key={b.id}>{b.name}</option>)}
              </select>
            </label>
            <label>{t('Price ($)')}<input name="price" type="number" required min="0.01" max="1000000" step="0.01" defaultValue={editing ? editing.priceCents / 100 : ''} /></label>
            <label>{t('Stock')}<input name="stock" type="number" required min="0" max="1000000" step="1" defaultValue={editing?.stock ?? 0} /></label>
            <label>{t('Image URL')}<input name="imageUrl" type="url" maxLength={1000} defaultValue={editing?.imageUrl ?? ''} /></label>
            <label className="wide">{t('Description')}<textarea name="description" rows={3} maxLength={5000} defaultValue={editing?.description} /></label>
            {!data.categories.length && <p className="error wide">{t('Add a category first, on the Categories page.')}</p>}
            {message && <p className="error wide">{message}</p>}
            <div className="wide actions">
              <button disabled={busy}>{t(editing ? 'Save changes' : 'Add product')}</button>
              <button type="button" className="light" onClick={() => setEditing(undefined)}>{t('Close')}</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

export default function ProductsAdmin() {
  return <Suspense><Products /></Suspense>;
}
