'use client';

import { type FormEvent, useCallback, useState } from 'react';
import type { Page, SlipPayment, SlipStatus } from '../../../../packages/shared/types';
import { date, t } from '../../i18n';
import { api, money } from '../../lib';
import { Pager } from '../ui';
import { useLoad } from '../use-load';

const TABS: [SlipStatus, string][] = [
  ['submitted', 'Waiting'],
  ['succeeded', 'Approved'],
  ['failed', 'Rejected'],
];

export default function PaymentsAdmin() {
  const [status, setStatus] = useState<SlipStatus>('submitted');
  const [page, setPage] = useState(1);
  const load = useCallback(
    () => api<Page<SlipPayment>>(`/admin/payments?status=${status}&page=${page}&pageSize=10`),
    [status, page],
  );
  const { data, message, busy, run, reload } = useLoad(load);

  function approve(event: FormEvent<HTMLFormElement>, payment: SlipPayment) {
    event.preventDefault();
    const bankReference = String(new FormData(event.currentTarget).get('bankReference'));
    const question = 'Check your bank account first: has {amount} for order {number} arrived? A slip photo can be faked.';
    if (!confirm(t(question, { amount: money(payment.amountCents), number: payment.order.number }))) return;
    run(() => api(`/admin/payments/${payment.id}/approve`, 'POST', { bankReference }));
  }

  function reject(event: FormEvent<HTMLFormElement>, payment: SlipPayment) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get('reason'));
    run(() => api(`/admin/payments/${payment.id}/reject`, 'POST', { reason }));
  }

  return (
    <>
      <div className="head">
        <div>
          <h1>{t('Payments')}</h1>
          <p>{t('Check bank transfer slips against your bank account')}</p>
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
              <th>{t('Order')}</th><th>{t('Customer')}</th><th>{t('Total')}</th><th>{t('Date')}</th><th>{t('Slip')}</th>
              <th>{t(status === 'submitted' ? 'Your answer' : status === 'failed' ? 'Reason' : 'Bank reference number')}</th>
            </tr>
          </thead>
          <tbody>
            {data?.items.map((payment) => (
              <tr key={payment.id}>
                <td>{payment.order.number}<div><span className={`badge ${payment.order.status}`}>{t(payment.order.status)}</span></div></td>
                <td>{payment.order.customer}<div className="muted">{payment.order.phone}</div></td>
                <td>{money(payment.amountCents)}</td>
                <td>{date(payment.submittedAt)}</td>
                <td><a href={payment.slipUrl} target="_blank" rel="noreferrer">{t('See slip')}</a></td>
                <td>
                  {status === 'submitted' ? (
                    <>
                      <form className="answer" onSubmit={(e) => approve(e, payment)}>
                        <input name="bankReference" required maxLength={100} placeholder={t('Bank reference number')} aria-label={t('Bank reference number')} />
                        <button disabled={busy}>{t('Approve')}</button>
                      </form>
                      <form className="answer" onSubmit={(e) => reject(e, payment)}>
                        <input name="reason" required maxLength={500} placeholder={t('Reason')} aria-label={t('Reason')} />
                        <button className="light" disabled={busy}>{t('Reject')}</button>
                      </form>
                    </>
                  ) : status === 'failed' ? payment.rejectReason : payment.bankReference}
                </td>
              </tr>
            ))}
            {data?.total === 0 && <tr><td colSpan={6} className="muted">{t('Nothing here yet.')}</td></tr>}
          </tbody>
        </table>
      </div>
      <Pager page={page} pageSize={10} total={data?.total ?? 0} onChange={setPage} />
    </>
  );
}
