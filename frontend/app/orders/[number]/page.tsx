'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import type { OrderToPay } from '../../../../packages/shared/types';
import { date, t } from '../../i18n';
import { api, money, optionText, useStore } from '../../lib';

const MAX_SLIP_BYTES = 5 * 1024 * 1024;

export default function OrderPage() {
  const { number } = useParams<{ number: string }>();
  const { user, ready } = useStore();
  const [order, setOrder] = useState<OrderToPay>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // Reads again now and then, to show the admin's answer and the time left.
  useEffect(() => {
    if (!user) return;
    let stale = false;
    const load = () => {
      setNow(Date.now());
      api<OrderToPay>(`/orders/${encodeURIComponent(number)}`)
        .then((found) => !stale && setOrder(found))
        .catch((error) => !stale && setMessage(error.message));
    };
    load();
    const timer = setInterval(load, 30_000);
    return () => {
      stale = true;
      clearInterval(timer);
    };
  }, [user, number]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if ((form.get('slip') as File).size > MAX_SLIP_BYTES) return setMessage(t('The photo is larger than 5 MB'));
    setBusy(true);
    setMessage('');
    try {
      setOrder(await api<OrderToPay>(`/orders/${encodeURIComponent(number)}/slip`, 'POST', form));
    } catch (error) {
      setMessage((error as Error).message);
    }
    setBusy(false);
  }

  if (!ready) return null;
  if (!user) return <><h1>{t('My orders')}</h1><Link className="button" href={`/login?next=/orders/${number}`}>{t('Log in to see your orders')}</Link></>;
  if (!order) return <p className={message ? 'error' : 'muted'}>{message || t('Loading…')}</p>;

  const waiting = order.slip?.status === 'submitted';
  const left = order.expiresAt ? Math.max(0, Math.floor((new Date(order.expiresAt).getTime() - now) / 60_000)) : null;
  const canSend = order.status === 'pending_payment' && !waiting && left !== 0;

  return (
    <div className="form">
      <h1>{t('Order {number}', { number: order.number })}</h1>
      <div className="box">
        {order.items.map((item) => (
          <div className="row" key={item.id}>
            <span>{[item.name, optionText(item.options)].filter(Boolean).join(' ')} × {item.quantity}</span>
            <span>{money(item.priceCents * item.quantity)}</span>
          </div>
        ))}
        <div className="row"><span>{t('Shipping')}</span><span>{money(order.shippingCents)}</span></div>
        <div className="row"><strong>{t('Total')}</strong><span className="price">{money(order.totalCents)}</span></div>
        {order.shopName && <div className="muted">{t('Sold by {shop}', { shop: order.shopName })}</div>}
        <div className="muted">{date(order.createdAt)} · <span className={`badge ${order.status}`}>{t(order.status)}</span></div>
      </div>

      {order.status === 'pending_payment' && (
        <div className="box">
          <h2>{t(order.qrUrl ? 'Pay by QR code' : 'Pay by bank transfer')}</h2>
          {order.qrUrl && (
            <>
              <img className="qr" src={order.qrUrl} alt={t('Payment QR code')} />
              <p className="muted">{t('Scan with your banking app, enter the exact amount, then upload the receipt below.')}</p>
              {!order.bank && (
                <dl className="bank">
                  <dt>{t('Amount to transfer')}</dt><dd>{money(order.totalCents)}</dd>
                  <dt>{t('Order number')}</dt><dd>{order.number}</dd>
                </dl>
              )}
            </>
          )}
          {order.bank ? (
            <dl className="bank">
              <dt>{t('Bank')}</dt><dd>{order.bank.name}</dd>
              <dt>{t('Account name')}</dt><dd>{order.bank.accountName}</dd>
              <dt>{t('Account number')}</dt><dd>{order.bank.accountNumber}</dd>
              <dt>{t('Amount to transfer')}</dt><dd>{money(order.totalCents)}</dd>
              <dt>{t('Order number')}</dt><dd>{order.number}</dd>
            </dl>
          ) : !order.qrUrl && (
            <p className="error">{t('The shop has not added its bank account yet. Please contact the shop.')}</p>
          )}
          {!waiting && left !== null && (
            <p>{left ? t('Time left to pay: {hours} h {minutes} min', { hours: Math.floor(left / 60), minutes: left % 60 }) : t('The time to pay is over. This order will be cancelled.')}</p>
          )}
          <p className="muted">{t('Never share your bank password, PIN or OTP with anyone.')}</p>
        </div>
      )}

      {waiting && <p className="box">{t('Your slip is being checked. We will update this page.')}</p>}
      {canSend && order.slip?.status === 'failed' && <p className="error">{t('Your slip was not accepted: {reason}', { reason: order.slip.rejectReason ?? '' })}</p>}
      {order.status === 'paid' && <p className="box">{t('Payment received. Thank you!')}</p>}
      {order.slip && <a href={order.slip.url} target="_blank" rel="noreferrer">{t('See your slip')}</a>}

      {canSend && (
        <form className="box form" onSubmit={send}>
          <label>{t('Upload your transfer slip')}<input name="slip" type="file" accept="image/jpeg,image/png,image/webp" required /></label>
          <span className="muted">{t('JPG, PNG or WebP, 5 MB or less')}</span>
          <button disabled={busy}>{t(busy ? 'Sending…' : 'Send slip')}</button>
        </form>
      )}
      {message && <p className="error">{message}</p>}
      <Link href="/orders">← {t('My orders')}</Link>
    </div>
  );
}
