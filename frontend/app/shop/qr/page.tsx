'use client';

import { type FormEvent, useCallback } from 'react';
import type { MyShop } from '../../../../packages/shared/types';
import { useLoad } from '../../admin/use-load';
import { t } from '../../i18n';
import { api } from '../../lib';

export default function ShopQr() {
  const load = useCallback(() => api<MyShop>('/my-shop'), []);
  const { data, message, busy, run } = useLoad(load);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (await run(() => api('/my-shop/qr', 'POST', new FormData(form)))) form.reset();
  }

  return (
    <>
      <div className="head">
        <div>
          <h1>{t('Payment QR code')}</h1>
          <p>{t('Customers scan this code to pay your shop')}</p>
        </div>
      </div>
      {message && <p className="error">{message}</p>}
      {data?.qrUrl && <img className="qr" style={{ margin: '0 0 16px' }} src={data.qrUrl} alt={t('Payment QR code')} />}
      <form className="box fields" onSubmit={save} style={{ maxWidth: 420 }}>
        <label className="wide">{t('Upload your bank QR code image (for example your KHQR).')}
          <input name="qr" type="file" accept="image/jpeg,image/png,image/webp" required />
        </label>
        <span className="muted wide">{t('JPG, PNG or WebP, 5 MB or less')}</span>
        <div className="wide actions"><button disabled={busy}>{t('Save QR code')}</button></div>
      </form>
    </>
  );
}
