import type { Order, OrderStatus } from '../../../packages/shared/types';
import { date, t } from '../i18n';
import { api, money } from '../lib';

// The same steps the API allows.
const NEXT: Record<OrderStatus, OrderStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};
const ACTION: Record<OrderStatus, string> = { pending: '', confirmed: 'Confirm', shipped: 'Ship', delivered: 'Deliver', cancelled: 'Cancel' };

export function OrdersTable({ orders, busy, run }: { orders?: Order[]; busy: boolean; run: (change: () => Promise<unknown>) => void }) {
  function setStatus(id: number, status: OrderStatus) {
    if (status === 'cancelled' && !confirm(t('Cancel order #{id}? This cannot be undone.', { id }))) return;
    run(() => api(`/orders/${id}/status`, 'PATCH', { status }));
  }

  return (
    <div className="table">
      <table>
        <thead>
          <tr><th>{t('Order')}</th><th>{t('Customer')}</th><th>{t('Items')}</th><th>{t('Date')}</th><th>{t('Total')}</th><th>{t('Status')}</th><th>{t('Next step')}</th></tr>
        </thead>
        <tbody>
          {orders?.map((order) => (
            <tr key={order.id}>
              <td>#{order.id}</td>
              <td>{order.user?.name}<div className="muted">{order.phone}</div></td>
              <td title={`${order.shippingName}, ${order.address}`}>{order.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')}</td>
              <td>{date(order.createdAt)}</td>
              <td>{money(order.totalCents)}</td>
              <td><span className={`badge ${order.status}`}>{t(order.status)}</span></td>
              <td>
                {NEXT[order.status].map((status) => (
                  <button key={status} className="light" disabled={busy} onClick={() => setStatus(order.id, status)}>
                    {t(ACTION[status])}
                  </button>
                ))}
              </td>
            </tr>
          ))}
          {orders?.length === 0 && <tr><td colSpan={7} className="muted">{t('No orders yet.')}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
