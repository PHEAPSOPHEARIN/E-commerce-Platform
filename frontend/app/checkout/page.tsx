'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import type { Address, PlacedOrder } from '../../../packages/shared/types';
import { t } from '../i18n';
import { api, money, useStore } from '../lib';

/** Sent with the order so a repeated request cannot make a second one. */
const newRequestKey = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

export default function CheckoutPage() {
  const { user, ready, cart, setCart } = useStore();
  const router = useRouter();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [requestKey] = useState(newRequestKey);
  const [saved, setSaved] = useState<Address[]>([]);
  // '' means "type a new address".
  const [addressId, setAddressId] = useState('');

  useEffect(() => {
    if (!user) return;
    api<Address[]>('/addresses')
      .then((found) => {
        setSaved(found);
        setAddressId(found[0]?.id ?? '');
      })
      .catch(() => {});
  }, [user]);

  async function order(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    try {
      const address = Object.fromEntries(new FormData(event.currentTarget));
      delete address.saved;
      const placed = await api<PlacedOrder>('/orders', 'POST', addressId ? { requestKey, addressId } : { requestKey, address });
      setCart({ items: [], subtotalCents: 0, shippingCents: 0, totalCents: 0 });
      // Straight to paying. With several shops, each order is paid from the list.
      router.push(placed.orderNumbers.length > 1 ? '/orders' : `/orders/${placed.number}`);
    } catch (error) {
      setMessage((error as Error).message);
      setBusy(false);
    }
  }

  if (!ready) return null;
  if (!user) return <><h1>{t('Checkout')}</h1><Link className="button" href="/login?next=/checkout">{t('Log in to check out')}</Link></>;
  return (
    <form className="form" onSubmit={order}>
      <h1>{t('Checkout')}</h1>
      {saved.length > 0 && (
        <label>{t('Delivery address')}
          <select name="saved" value={addressId} onChange={(e) => setAddressId(e.target.value)}>
            {saved.map((a) => <option key={a.id} value={a.id}>{[a.recipient, a.line1, a.city].join(', ')}</option>)}
            <option value="">{t('A new address')}</option>
          </select>
        </label>
      )}
      {!addressId && (
        <>
          <label>{t('Full name')}<input name="recipient" required maxLength={100} defaultValue={user.name} /></label>
          <label>{t('Phone')}<input name="phone" required minLength={6} maxLength={30} /></label>
          <label>{t('Street and house number')}<input name="line1" required minLength={3} maxLength={200} /></label>
          <label>{t('Address line 2 (optional)')}<input name="line2" maxLength={200} /></label>
          <label>{t('City or province')}<input name="city" required maxLength={100} /></label>
          <label>{t('Postcode (optional)')}<input name="postcode" maxLength={20} /></label>
          <label>{t('Country code')}<input name="country" required pattern="[A-Za-z]{2}" maxLength={2} defaultValue="KH" /></label>
        </>
      )}
      <div className="row"><span>{t('Subtotal')}</span><span>{money(cart.subtotalCents)}</span></div>
      <div className="row"><span>{t('Shipping')}</span><span>{money(cart.shippingCents)}</span></div>
      <div className="row"><span>{t('Total')}</span><span className="price">{money(cart.totalCents)}</span></div>
      {message && <p className="error">{message}</p>}
      <button disabled={busy || !cart.items.length}>{t('Place order')}</button>
    </form>
  );
}
