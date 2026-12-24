'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { t } from '../i18n';
import { api, money, useStore } from '../lib';

export default function CheckoutPage() {
  const { user, cart, setCart } = useStore();
  const router = useRouter();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function order(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    try {
      await api('/orders', 'POST', Object.fromEntries(new FormData(event.currentTarget)));
      setCart({ items: [], totalCents: 0 });
      router.push('/orders');
    } catch (error) {
      setMessage((error as Error).message);
      setBusy(false);
    }
  }

  return (
    <form className="form" onSubmit={order}>
      <h1>{t('Checkout')}</h1>
      <label>{t('Full name')}<input name="shippingName" required maxLength={100} defaultValue={user?.name} key={user?.id} /></label>
      <label>{t('Phone')}<input name="phone" required minLength={6} maxLength={30} /></label>
      <label>{t('Delivery address')}<textarea name="address" required minLength={5} maxLength={500} rows={3} /></label>
      <div className="row"><span>{t('Total')}</span><span className="price">{money(cart.totalCents)}</span></div>
      {message && <p className="error">{message}</p>}
      <button disabled={busy || !cart.items.length}>{t('Place order')}</button>
    </form>
  );
}
