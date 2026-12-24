'use client';

import Link from 'next/link';
import { type FormEvent, useEffect, useState } from 'react';
import type { ShopApplication } from '../../../packages/shared/types';
import { t } from '../i18n';
import { api, useStore } from '../lib';

type Mine = { application: ShopApplication | null };

export default function OpenShopPage() {
  const { user, ready } = useStore();
  // undefined: still loading.
  const [application, setApplication] = useState<ShopApplication | null>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setApplication(undefined);
    if (user) api<Mine>('/shop-applications/mine').then((found) => setApplication(found.application)).catch((e) => setMessage(e.message));
  }, [user]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const body = Object.fromEntries(new FormData(event.currentTarget));
      setApplication((await api<Mine>('/shop-applications', 'POST', body)).application);
    } catch (error) {
      setMessage((error as Error).message);
    }
    setBusy(false);
  }

  if (!ready) return null;
  if (!user) return <><h1>{t('Open a Shop')}</h1><Link className="button" href="/login?next=/open-shop">{t('Log in to apply')}</Link></>;

  const rejected = application?.status === 'rejected';
  return (
    <div className="form">
      <h1>{t('Open a Shop')}</h1>
      {message && <p className="error">{message}</p>}
      {application === undefined && !message && <p className="muted">{t('Loading…')}</p>}
      {application && !rejected && (
        <div className="box">
          <span className={`badge ${application.status}`}>{t(application.status)}</span>
          <p>
            {t(application.status === 'approved' ? 'Your shop “{shop}” was approved.' : 'Your application for “{shop}” is waiting for an answer.', { shop: application.shopName })}
          </p>
          {application.status === 'approved' && <Link className="button" href="/shop">{t('Go to my shop')}</Link>}
        </div>
      )}
      {(application === null || rejected) && (
        <>
          {rejected ? (
            <div className="box">
              <p className="error">{t('Your application was rejected: {reason}', { reason: application.rejectReason ?? '' })}</p>
              <p>{t('You can correct it and send it again.')}</p>
            </div>
          ) : (
            <p className="muted">{t('Tell us about your shop. An admin will check your application.')}</p>
          )}
          <form className="form" onSubmit={send}>
            <label>{t('Shop name')}<input name="shopName" required minLength={2} maxLength={100} defaultValue={application?.shopName} /></label>
            <label>{t('Phone')}<input name="phone" type="tel" required minLength={6} maxLength={30} defaultValue={application?.phone} /></label>
            <label>{t('Shop address')}<input name="address" required maxLength={300} defaultValue={application?.address} /></label>
            <label>{t('What will you sell?')}<textarea name="description" required rows={4} maxLength={1000} defaultValue={application?.description} /></label>
            <button disabled={busy}>{t('Send application')}</button>
          </form>
        </>
      )}
    </div>
  );
}
