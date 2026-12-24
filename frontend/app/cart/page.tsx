'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { Cart } from '../../../packages/shared/types';
import { t } from '../i18n';
import { api, money, optionText, useStore } from '../lib';

export default function CartPage() {
  const { user, ready, cart, setCart } = useStore();
  const [message, setMessage] = useState('');
  const change = (request: Promise<Cart>) => {
    setMessage('');
    request.then(setCart).catch((error) => setMessage(error.message));
  };
  const set = (variantId: string, quantity: number) => change(api('/cart/items', 'PUT', { variantId, quantity }));

  if (!ready) return null;
  return (
    <>
      <h1>{t('Your cart')}</h1>
      {message && <p className="error">{message}</p>}
      {!cart.items.length && <p className="muted">{t('Your cart is empty.')} <Link href="/">{t('Start shopping →')}</Link></p>}
      {cart.items.map((item) => (
        <div className="box row" key={item.variantId}>
          <div>
            <strong>{item.name}</strong>
            {item.shopName && <div className="muted">{t('Sold by {shop}', { shop: item.shopName })}</div>}
            <div className="muted">
              {[optionText(item.options), t('{price} each', { price: money(item.priceCents) })].filter(Boolean).join(' · ')}
            </div>
          </div>
          <div className="row">
            <button className="light" disabled={item.quantity <= 1} onClick={() => set(item.variantId, item.quantity - 1)}>−</button>
            <span>{item.quantity}</span>
            <button className="light" disabled={item.quantity >= item.stock} onClick={() => set(item.variantId, item.quantity + 1)}>+</button>
            <span className="price">{money(item.quantity * item.priceCents)}</span>
            <button className="light" onClick={() => change(api(`/cart/items/${item.variantId}`, 'DELETE'))}>{t('Remove')}</button>
          </div>
        </div>
      ))}
      {cart.items.length > 0 && (
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          {cart.shippingCents > 0 && <span className="muted">{t('Shipping {price}', { price: money(cart.shippingCents) })}</span>}
          <span className="price">{t('Total {price}', { price: money(cart.totalCents) })}</span>
          <Link className="button" href={user ? '/checkout' : '/login?next=/checkout'}>{t('Checkout')}</Link>
        </div>
      )}
    </>
  );
}
