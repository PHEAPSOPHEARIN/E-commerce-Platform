'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import type { AuthResponse } from '../../../packages/shared/types';
import { t } from '../i18n';
import { api, useStore } from '../lib';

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
      const session = await api<AuthResponse>(register ? '/auth/register' : '/auth/login', 'POST', body);
      signIn(session);
      router.push(session.user.role === 'admin' ? '/admin' : '/');
    } catch (error) {
      setMessage((error as Error).message);
    }
  }

  return (
    <form className="form" onSubmit={submit}>
      <h1>{t(register ? 'Create your account' : 'Welcome back')}</h1>
      {register && <label>{t('Name')}<input name="name" required maxLength={100} /></label>}
      <label>{t('Email')}<input name="email" type="email" required /></label>
      <label>{t('Password')}<input name="password" type="password" required minLength={8} maxLength={72} /></label>
      {message && <p className="error">{message}</p>}
      <button>{t(register ? 'Create account' : 'Log in')}</button>
      <button type="button" className="light" onClick={() => setRegister(!register)}>
        {t(register ? 'I already have an account' : 'Create an account')}
      </button>
    </form>
  );
}
