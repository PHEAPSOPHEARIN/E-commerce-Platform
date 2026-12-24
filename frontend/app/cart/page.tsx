'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { Cart } from '../../../packages/shared/types';
import { t } from '../i18n';
import { api, money, useStore } from '../lib';

export default function CartPage() {
  const { user, ready, cart, setCart } = useStore();
  const [message, setMessage] = useState('');
  const change = (request: Promise<Cart>) => {
    setMessage('');
    request.then(setCart).catch((error) => setMessage(error.message));
  };

  if (!ready) return null;
  if (!user) return <><h1>{t('Your cart')}</h1><Link className="button" href="/login">{t('Log in to see your cart')}</Link></>;
  return (
    <>
      <h1>{t('Your cart')}</h1>
      {message && <p className="error">{message}</p>}
      {!cart.items.length && <p className="muted">{t('Your cart is empty.')} <Link href="/">{t('Start shopping →')}</Link></p>}
      {cart.items.map(({ productId, quantity, product }) => (
        <div className="box row" key={productId}>
          <div><strong>{product.name}</strong><div className="muted">{t('{price} each', { price: money(product.salePriceCents ?? product.priceCents) })}</div></div>
          <div className="row">
            <button className="light" disabled={quantity <= 1} onClick={() => change(api('/cart/items', 'PUT', { productId, quantity: quantity - 1 }))}>−</button>
            <span>{quantity}</span>
            <button className="light" onClick={() => change(api('/cart/items', 'PUT', { productId, quantity: quantity + 1 }))}>+</button>
            <span className="price">{money(quantity * (product.salePriceCents ?? product.priceCents))}</span>
            <button className="light" onClick={() => change(api(`/cart/items/${productId}`, 'DELETE'))}>{t('Remove')}</button>
          </div>
        </div>
      ))}
      {cart.items.length > 0 && (
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <span className="price">{t('Total {price}', { price: money(cart.totalCents) })}</span>
          <Link className="button" href="/checkout">{t('Checkout')}</Link>
        </div>
      )}
    </>
  );
}
