'use client';

import { useRouter } from 'next/navigation';
import { createContext, Fragment, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import type { AuthResponse, Cart, Product, User } from '../../packages/shared/types';
import { getLanguage, type Lang, setLanguage, t } from './i18n';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const token = localStorage.getItem('token');
  let response: Response;
  try {
    response = await fetch(API + path, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error(t('Cannot reach the server. Is the API running?'));
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error([data?.message ?? 'Something went wrong'].flat().map((message) => t(String(message))).join(', '));
  return data as T;
}

export const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

interface Store {
  user: User | null;
  ready: boolean;
  cart: Cart;
  wishlist: number[];
  toggleWish: (productId: number) => void;
  setCart: (cart: Cart) => void;
  signIn: (session: AuthResponse) => void;
  signOut: () => void;
  switchLanguage: () => void;
}
const empty: Cart = { items: [], totalCents: 0 };
const StoreContext = createContext<Store>(null!);
export const useStore = () => useContext(StoreContext);

export function Provider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [cart, setCart] = useState<Cart>(empty);

  const [wishlist, setWishlist] = useState<number[]>([]);

  // Khmer unless this browser chose English before.
  const [lang, setLang] = useState<Lang>('km');
  setLanguage(lang);
  useEffect(() => {
    if (localStorage.getItem('lang') === 'en') setLang('en');
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const switchLanguage = useCallback(() => {
    const next = getLanguage() === 'km' ? 'en' : 'km';
    localStorage.setItem('lang', next);
    setLang(next);
  }, []);

  // The wishlist is kept in this browser only.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('wishlist') ?? '[]');
      if (Array.isArray(saved)) setWishlist(saved.filter(Number.isInteger));
    } catch {}
  }, []);
  const toggleWish = useCallback((id: number) => {
    setWishlist((list) => {
      const next = list.includes(id) ? list.filter((other) => other !== id) : [...list, id];
      localStorage.setItem('wishlist', JSON.stringify(next));
      return next;
    });
  }, []);

  const signOut = useCallback(() => {
    localStorage.removeItem('token');
    setUser(null);
    setCart(empty);
  }, []);
  const signIn = useCallback((session: AuthResponse) => {
    localStorage.setItem('token', session.token);
    setUser(session.user);
    api<Cart>('/cart').then(setCart).catch(() => {});
  }, []);

  useEffect(() => {
    if (!localStorage.getItem('token')) return setReady(true);
    Promise.all([api<User>('/auth/me'), api<Cart>('/cart')])
      .then(([me, saved]) => {
        setUser(me);
        setCart(saved);
      })
      .catch(signOut)
      .finally(() => setReady(true));
  }, [signOut]);

  return <StoreContext.Provider value={{ user, ready, cart, wishlist, toggleWish, setCart, signIn, signOut, switchLanguage }}>
    {/* A new key redraws every screen in the chosen language. */}
    <Fragment key={lang}>{children}</Fragment>
  </StoreContext.Provider>;
}

export function Picture({ product }: { product: Product }) {
  return product.imageUrl ? (
    <img className="picture" src={product.imageUrl} alt={product.name} />
  ) : (
    <div className="picture" aria-hidden>{product.name[0]}</div>
  );
}

/** Adds one more of a product, or sends a visitor to the log in page. */
export function useAddToCart() {
  const { user, cart, setCart } = useStore();
  const router = useRouter();
  return async (product: Product) => {
    if (!user) {
      router.push('/login');
      return;
    }
    const quantity = (cart.items.find((item) => item.productId === product.id)?.quantity ?? 0) + 1;
    setCart(await api<Cart>('/cart/items', 'PUT', { productId: product.id, quantity }));
  };
}

export function LanguageButton({ className = 'light' }: { className?: string }) {
  const { switchLanguage } = useStore();
  const khmer = getLanguage() === 'km';
  return (
    <button type="button" className={className} onClick={switchLanguage} lang={khmer ? 'en' : 'km'}>
      {khmer ? 'English' : 'ខ្មែរ'}
    </button>
  );
}
