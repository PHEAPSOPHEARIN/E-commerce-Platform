import type { Page } from '../../../packages/shared/types';
import { t } from '../i18n';
import { Icon, type IconName } from '../icons';
import { api } from '../lib';

/** Reads every page of a list. */
export async function fetchAll<T>(path: string): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; ; page++) {
    const found = await api<Page<T>>(`${path}?page=${page}&pageSize=100`);
    items.push(...found.items);
    if (!found.items.length || items.length >= found.total) return items;
  }
}

export interface StatProps {
  label: string;
  value: string | number;
  icon: IconName;
  tone: 'orange' | 'blue' | 'purple' | 'amber';
  note: string;
  /** Change against last month, in percent, or a ready-made text. */
  change?: number | string | null;
}

export function Stats({ cards }: { cards: StatProps[] }) {
  return (
    <div className="stats">
      {cards.map(({ label, value, icon, tone, note, change }) => (
        <div className="stat" key={label}>
          <i className={`tone-${tone}`}><Icon name={icon} /></i>
          <div><small>{label}</small><strong>{value}</strong></div>
          <footer>
            <span>{note}</span>
            {typeof change === 'number' && <span className={change < 0 ? 'down' : 'up'}>{change < 0 ? '↓' : '↑'} {Math.abs(change)}%</span>}
            {typeof change === 'string' && <span className="up">{change}</span>}
          </footer>
        </div>
      ))}
    </div>
  );
}

export function Pager({ page, pageSize, total, onChange }: { page: number; pageSize: number; total: number; onChange: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const shown = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  return (
    <div className="pager">
      <span>{t('Showing {from}-{to} of {total}', { from: total ? (page - 1) * pageSize + 1 : 0, to: Math.min(page * pageSize, total), total })}</span>
      <div className="tools">
        <button className="light" disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label={t('Previous page')}>‹</button>
        {shown.map((n, i) => (
          <span key={n}>
            {i > 0 && n - shown[i - 1] > 1 && '… '}
            <button className={n === page ? '' : 'light'} onClick={() => onChange(n)}>{n}</button>
          </span>
        ))}
        <button className="light" disabled={page >= pages} onClick={() => onChange(page + 1)} aria-label={t('Next page')}>›</button>
      </div>
    </div>
  );
}
