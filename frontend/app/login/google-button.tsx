'use client';

import { useEffect, useRef } from 'react';
import type { AuthResponse } from '../../../packages/shared/types';
import { getLanguage } from '../i18n';
import { api } from '../lib';

/** The parts of Google's sign-in script that are used here. */
interface Google {
  accounts: {
    id: {
      initialize: (settings: { client_id: string; callback: (answer: { credential: string }) => void }) => void;
      renderButton: (box: HTMLElement, look: Record<string, string | number>) => void;
    };
  };
}
const google = () => (window as unknown as { google?: Google }).google;
const SCRIPT = 'https://accounts.google.com/gsi/client';

/** "Sign in with Google". Shows nothing until GOOGLE_CLIENT_ID is set on the API. */
export function GoogleButton({ onSession, onError }: { onSession: (session: AuthResponse) => void; onError: (message: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  // The button is drawn once, so it reads the newest handlers from here.
  const latest = useRef({ onSession, onError });
  latest.current = { onSession, onError };

  useEffect(() => {
    let stale = false;
    async function signIn({ credential }: { credential: string }) {
      try {
        latest.current.onSession(await api<AuthResponse>('/auth/google', 'POST', { credential }));
      } catch (error) {
        latest.current.onError((error as Error).message);
      }
    }
    function draw(clientId: string) {
      if (stale || !box.current || !google()) return;
      google()!.accounts.id.initialize({ client_id: clientId, callback: signIn });
      google()!.accounts.id.renderButton(box.current, { theme: 'outline', size: 'large', width: 320, locale: getLanguage() });
    }
    api<{ clientId: string | null }>('/auth/google')
      .then(({ clientId }) => {
        if (stale || !clientId) return;
        if (google()) return draw(clientId);
        const script = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT}"]`) ?? document.createElement('script');
        script.addEventListener('load', () => draw(clientId), { once: true });
        if (!script.src) {
          script.src = SCRIPT;
          script.async = true;
          document.head.append(script);
        }
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, []);

  return <div ref={box} className="google" />;
}
