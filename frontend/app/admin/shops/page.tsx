'use client';

import { type FormEvent, useCallback, useState } from 'react';
import type { Page, ShopApplicationToReview, ShopStatus } from '../../../../packages/shared/types';
import { date, t } from '../../i18n';
import { api } from '../../lib';
import { Pager } from '../ui';
import { useLoad } from '../use-load';

const TABS: [ShopStatus, string][] = [
  ['pending', 'Waiting'],
  ['approved', 'Approved'],
  ['rejected', 'Rejected'],
];
// Long text wraps here, although dashboard tables keep one line by default.
const wrap = { whiteSpace: 'normal', minWidth: 220, overflowWrap: 'anywhere' } as const;

export default function ShopsAdmin() {
  const [status, setStatus] = useState<ShopStatus>('pending');
  const [page, setPage] = useState(1);
  const load = useCallback(
    () => api<Page<ShopApplicationToReview>>(`/admin/shop-applications?status=${status}&page=${page}&pageSize=10`),
    [status, page],
  );
  const { data, message, busy, run, reload } = useLoad(load);

  function approve(application: ShopApplicationToReview) {
    if (!confirm(t('Approve the shop “{shop}”?', { shop: application.shopName }))) return;
    run(() => api(`/admin/shop-applications/${application.id}/approve`, 'POST'));
  }

  function reject(event: FormEvent<HTMLFormElement>, application: ShopApplicationToReview) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get('reason'));
    run(() => api(`/admin/shop-applications/${application.id}/reject`, 'POST', { reason }));
  }

  const columns = status === 'approved' ? 5 : 6;
  return (
    <>
      <div className="head">
        <div>
          <h1>{t('Shop applications')}</h1>
          <p>{t('Approve or reject customers who want to open a shop')}</p>
        </div>
        <button className="light" onClick={reload}>{t('Refresh')}</button>
      </div>
      {message && <p className="error">{message}</p>}
      <div className="bar">
        <div className="tools">
          {TABS.map(([value, label]) => (
            <button key={value} className={value === status ? 'tab on' : 'tab'} onClick={() => { setStatus(value); setPage(1); }}>
              {t(label)}
            </button>
          ))}
        </div>
      </div>
      <div className="table">
        <table>
          <thead>
            <tr>
              <th>{t('Shop name')}</th><th>{t('Customer')}</th><th>{t('Shop address')}</th><th>{t('What will you sell?')}</th><th>{t('Date')}</th>
              {status !== 'approved' && <th>{t(status === 'pending' ? 'Your answer' : 'Reason')}</th>}
            </tr>
          </thead>
          <tbody>
            {data?.items.map((application) => (
              <tr key={application.id}>
                <td style={wrap}>{application.shopName}</td>
                <td>{application.applicant.name}<div className="muted">{application.applicant.email}</div><div className="muted">{application.phone}</div></td>
                <td style={wrap}>{application.address}</td>
                <td style={wrap}>{application.description}</td>
                <td>{date(application.createdAt)}</td>
                {status === 'pending' && (
                  <td>
                    <div className="answer"><button disabled={busy} onClick={() => approve(application)}>{t('Approve')}</button></div>
                    <form className="answer" onSubmit={(e) => reject(e, application)}>
                      <input name="reason" required maxLength={500} placeholder={t('Reason')} aria-label={t('Reason')} />
                      <button className="light" disabled={busy}>{t('Reject')}</button>
                    </form>
                  </td>
                )}
                {status === 'rejected' && <td style={wrap}>{application.rejectReason}</td>}
              </tr>
            ))}
            {data?.total === 0 && <tr><td colSpan={columns} className="muted">{t('Nothing here yet.')}</td></tr>}
          </tbody>
        </table>
      </div>
      <Pager page={page} pageSize={10} total={data?.total ?? 0} onChange={setPage} />
    </>
  );
}
