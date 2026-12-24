import type { FormEvent } from 'react';
import type { Order, OrderStatus, ShopOrder } from '../../../packages/shared/types';
import { date, t } from '../i18n';
import { api, money, optionText } from '../lib';

const ACTION: Record<OrderStatus, string> = {
  pending_payment: '',
  paid: 'Mark paid',
  shipped: 'Ship',
  delivered: 'Deliver',
  cancelled: 'Cancel',
  refunded: 'Mark refunded',
};
// Steps that cannot be undone, or that record money moving, are confirmed first.
const ASK: Partial<Record<OrderStatus, string>> = {
  cancelled: 'Cancel order {number}? This cannot be undone.',
  refunded: 'Has the money for order {number} been given back?',
};

interface Props {
  orders?: (Order & { slip?: ShopOrder['slip'] })[];
  busy: boolean;
  run: (change: () => Promise<unknown>) => void;
  /** A shop's own dashboard passes '/my-shop'. */
  base?: '' | '/my-shop';
}

export function OrdersTable({ orders, busy, run, base = '' }: Props) {
  function setStatus(order: Order, status: OrderStatus) {
    const question = ASK[status];
    if (question && !confirm(t(question, { number: order.number }))) return;
    run(() => api(`${base}/orders/${order.id}/status`, 'PATCH', { status }));
  }

  function approve(event: FormEvent<HTMLFormElement>, order: Order, slipId: string) {
    event.preventDefault();
    const bankReference = String(new FormData(event.currentTarget).get('bankReference'));
    const question = 'Check your bank account first: has {amount} for order {number} arrived? A slip photo can be faked.';
    if (!confirm(t(question, { amount: money(order.totalCents), number: order.number }))) return;
    run(() => api(`${base}/payments/${slipId}/approve`, 'POST', { bankReference }));
  }

  function reject(event: FormEvent<HTMLFormElement>, slipId: string) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get('reason'));
    run(() => api(`${base}/payments/${slipId}/reject`, 'POST', { reason }));
  }

  return (
    <div className="table">
      <table>
        <thead>
          <tr><th>{t('Order')}</th><th>{t('Customer')}</th><th>{t('Items')}</th><th>{t('Date')}</th><th>{t('Total')}</th><th>{t('Status')}</th><th>{t('Next step')}</th></tr>
        </thead>
        <tbody>
          {orders?.map((order) => {
            const to = order.shippingAddress;
            return (
              <tr key={order.id}>
                <td>{order.number}</td>
                <td>
                  {order.user?.name ?? to.recipient}<div className="muted">{to.phone}</div>
                  {base && <div className="muted">{[to.line1, to.line2, to.city].filter(Boolean).join(', ')}</div>}
                  {!base && order.shopName && <div className="muted">{t('Sold by {shop}', { shop: order.shopName })}</div>}
                </td>
                <td title={[to.recipient, to.line1, to.line2, to.city, to.postcode, to.country].filter(Boolean).join(', ')}>
                  {order.items.map((i) => `${[i.name, optionText(i.options)].filter(Boolean).join(' ')} × ${i.quantity}`).join(', ')}
                </td>
                <td>{date(order.createdAt)}</td>
                <td>{money(order.totalCents)}</td>
                <td>
                  <span className={`badge ${order.status}`}>{t(order.status)}</span>
                  {order.needsRefund && <span className="badge cancelled">{t('Needs refund')}</span>}
                </td>
                <td>
                  {order.slip && (
                    <>
                      <a href={order.slip.url} target="_blank" rel="noreferrer">{t('See slip')}</a>
                      <form className="answer" onSubmit={(e) => approve(e, order, order.slip!.id)}>
                        <input name="bankReference" required maxLength={100} placeholder={t('Bank reference number')} aria-label={t('Bank reference number')} />
                        <button disabled={busy}>{t('Approve')}</button>
                      </form>
                      <form className="answer" onSubmit={(e) => reject(e, order.slip!.id)}>
                        <input name="reason" required maxLength={500} placeholder={t('Reason')} aria-label={t('Reason')} />
                        <button className="light" disabled={busy}>{t('Reject')}</button>
                      </form>
                    </>
                  )}
                  <div className="steps">
                    {order.nextStatuses.map((status) => (
                      <button key={status} className="light" disabled={busy} onClick={() => setStatus(order, status)}>
                        {t(ACTION[status])}
                      </button>
                    ))}
                  </div>
                </td>
              </tr>
            );
          })}
          {orders?.length === 0 && <tr><td colSpan={7} className="muted">{t('No orders yet.')}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
