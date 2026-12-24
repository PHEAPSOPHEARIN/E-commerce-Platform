'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import type { AuthResponse } from '../../../packages/shared/types';
import { t } from '../i18n';
import { api, useStore } from '../lib';
import { GoogleButton } from './google-button';

export default function LoginPage() {
  const { signIn } = useStore();
  const router = useRouter();
  const [register, setRegister] = useState(false);
  const [message, setMessage] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    try {
      const body = Object.fromEntries(new FormData(event.currentTarget));
      enter(await api<AuthResponse>(register ? '/auth/register' : '/auth/login', 'POST', body));
    } catch (error) {
      setMessage((error as Error).message);
    }
  }

  function enter(session: AuthResponse) {
    signIn(session);
    // Only known pages: an address from the URL could lead anywhere.
    const next = new URLSearchParams(window.location.search).get('next');
    router.push(next && ['/checkout', '/open-shop', '/shop'].includes(next) ? next : { master: '/admin', admin: '/admin', shop: '/shop', customer: '/' }[session.user.role]);
  }

  return (
    <form className="form" onSubmit={submit}>
      <h1>{t(register ? 'Create your account' : 'Welcome back')}</h1>
      {register && <label>{t('Name')}<input name="name" required maxLength={100} /></label>}
      <label>{t('Email')}<input name="email" type="email" required /></label>
      <label>{t('Password')}<input name="password" type="password" required minLength={8} maxLength={72} /></label>
      {message && <p className="error">{message}</p>}
      <GoogleButton onSession={enter} onError={setMessage} />
      <button>{t(register ? 'Create account' : 'Log in')}</button>
      <button type="button" className="light" onClick={() => setRegister(!register)}>
        {t(register ? 'I already have an account' : 'Create an account')}
      </button>
    </form>
  );
}
