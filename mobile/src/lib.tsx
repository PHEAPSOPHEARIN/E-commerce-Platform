import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';
import type { AuthResponse, Cart, User } from '../../packages/shared/types';
import { type Lang, setLanguage, t } from './i18n';

// A phone cannot use "localhost": the API runs on the computer that serves this app.
const host = Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost';
const API = process.env.EXPO_PUBLIC_API_URL ?? `http://${host}:4000/api`;

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const token = await AsyncStorage.getItem('token');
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
    throw new Error(t('Cannot reach the server at {url}', { url: API }));
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error([data?.message ?? 'Something went wrong'].flat().map((message) => t(String(message))).join(', '));
  return data as T;
}

export const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

interface Store {
  user: User | null;
  cart: Cart;
  setCart: (cart: Cart) => void;
  signIn: (session: AuthResponse) => Promise<void>;
  signOut: () => Promise<void>;
  lang: Lang;
  switchLanguage: () => void;
}
const empty: Cart = { items: [], totalCents: 0 };
const StoreContext = createContext<Store>(null!);
export const useStore = () => useContext(StoreContext);

export function Provider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [cart, setCart] = useState<Cart>(empty);

  // Khmer unless this phone chose English before. Screens redraw because they read the store.
  const [lang, setLang] = useState<Lang>('km');
  setLanguage(lang);
  useEffect(() => {
    AsyncStorage.getItem('lang').then((saved) => saved === 'en' && setLang('en'));
  }, []);
  const switchLanguage = useCallback(() => {
    const next = lang === 'km' ? 'en' : 'km';
    AsyncStorage.setItem('lang', next);
    setLang(next);
  }, [lang]);

  const signOut = useCallback(async () => {
    await AsyncStorage.removeItem('token');
    setUser(null);
    setCart(empty);
  }, []);
  const signIn = useCallback(async (session: AuthResponse) => {
    await AsyncStorage.setItem('token', session.token);
    setUser(session.user);
    setCart(await api<Cart>('/cart'));
  }, []);

  useEffect(() => {
    AsyncStorage.getItem('token').then(async (token) => {
      if (!token) return;
      try {
        setUser(await api<User>('/auth/me'));
        setCart(await api<Cart>('/cart'));
      } catch {
        await signOut();
      }
    });
  }, [signOut]);

  return <StoreContext.Provider value={{ user, cart, setCart, signIn, signOut, lang, switchLanguage }}>{children}</StoreContext.Provider>;
}

export const colors = { ink: '#141414', accent: '#C0784A', cream: '#F6F1EC', muted: '#8A8580', edge: '#E9E4DF', tile: '#F4F2F0' };

export function Button({ label, onPress, light, disabled }: { label: string; onPress: () => void; light?: boolean; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled} style={[styles.button, light && styles.light, disabled && { opacity: 0.45 }]}>
      <Text style={[styles.buttonText, light && { color: colors.ink }]}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontWeight: '600' }}>{label}</Text>
      <TextInput {...props} style={[styles.input, props.multiline && { minHeight: 90, textAlignVertical: 'top' }]} />
    </View>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  pad: { padding: 16, gap: 12 },
  card: { borderWidth: 1, borderColor: colors.edge, borderRadius: 10, padding: 12, gap: 6 },
  picture: { backgroundColor: colors.tile, borderRadius: 8, aspectRatio: 1.3, alignItems: 'center', justifyContent: 'center' },
  letter: { fontSize: 48, color: colors.muted },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  bold: { fontWeight: '700' },
  muted: { color: colors.muted },
  price: { fontWeight: '800', fontSize: 17 },
  struck: { textDecorationLine: 'line-through' },
  error: { color: '#B91C1C' },
  input: { borderWidth: 1, borderColor: colors.edge, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 11, fontSize: 15 },
  button: { backgroundColor: colors.ink, borderColor: colors.ink, borderWidth: 1, borderRadius: 8, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center' },
  light: { backgroundColor: '#fff', borderColor: colors.edge },
  buttonText: { color: '#fff', fontWeight: '700' },
});
