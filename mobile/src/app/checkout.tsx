import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import type { Address, PlacedOrder } from '../../../packages/shared/types';
import { t } from '../i18n';
import { api, Button, emptyCart, Field, money, styles, useStore } from '../lib';

/** Sent with the order so a repeated request cannot make a second one. */
const newRequestKey = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

export default function Checkout() {
  const { user, cart, setCart } = useStore();
  const [requestKey] = useState(newRequestKey);
  const [saved, setSaved] = useState<Address[]>([]);
  // '' means "type a new address".
  const [addressId, setAddressId] = useState('');
  const [form, setForm] = useState({
    recipient: user?.name ?? '', phone: '', line1: '', line2: '', city: '', postcode: '', country: 'KH',
  });
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const field = (name: keyof typeof form) => ({
    value: form[name],
    onChangeText: (text: string) => setForm((now) => ({ ...now, [name]: text })),
  });

  useEffect(() => {
    if (!user) return;
    api<Address[]>('/addresses')
      .then((found) => {
        setSaved(found);
        setAddressId(found[0]?.id ?? '');
      })
      .catch(() => {});
  }, [user]);

  async function order() {
    const complete =
      form.recipient.trim() && form.phone.trim().length >= 6 && form.line1.trim().length >= 3 &&
      form.city.trim() && /^[A-Za-z]{2}$/.test(form.country.trim());
    if (!addressId && !complete) return setMessage(t('Please fill in the address'));
    setBusy(true);
    setMessage('');
    try {
      const placed = await api<PlacedOrder>('/orders', 'POST', addressId ? { requestKey, addressId } : { requestKey, address: form });
      setCart(emptyCart);
      // Straight to paying. With several shops, each order is paid from the list.
      if (placed.orderNumbers.length > 1) router.dismissTo('/orders');
      else router.replace({ pathname: '/order/[number]', params: { number: placed.number } });
    } catch (error) {
      setMessage((error as Error).message);
      setBusy(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
      {saved.length > 0 && (
        <>
          <Text style={styles.bold}>{t('Delivery address')}</Text>
          {saved.map((a) => (
            <Button
              key={a.id}
              light={a.id !== addressId}
              label={[a.recipient, a.line1, a.city].join(', ')}
              onPress={() => setAddressId(a.id)}
            />
          ))}
          <Button light={addressId !== ''} label={t('A new address')} onPress={() => setAddressId('')} />
        </>
      )}
      {!addressId && (
        <>
          <Field label={t('Full name')} {...field('recipient')} maxLength={100} />
          <Field label={t('Phone')} {...field('phone')} keyboardType="phone-pad" maxLength={30} />
          <Field label={t('Street and house number')} {...field('line1')} maxLength={200} />
          <Field label={t('Address line 2 (optional)')} {...field('line2')} maxLength={200} />
          <Field label={t('City or province')} {...field('city')} maxLength={100} />
          <Field label={t('Postcode (optional)')} {...field('postcode')} maxLength={20} />
          <Field label={t('Country code')} {...field('country')} autoCapitalize="characters" maxLength={2} />
        </>
      )}
      <View style={styles.row}>
        <Text>{t('Subtotal')}</Text>
        <Text>{money(cart.subtotalCents)}</Text>
      </View>
      <View style={styles.row}>
        <Text>{t('Shipping')}</Text>
        <Text>{money(cart.shippingCents)}</Text>
      </View>
      <View style={styles.row}>
        <Text>{t('Total')}</Text>
        <Text style={styles.price}>{money(cart.totalCents)}</Text>
      </View>
      {message ? <Text style={styles.error}>{message}</Text> : null}
      <Button label={t('Place order')} disabled={busy || !cart.items.length} onPress={order} />
    </ScrollView>
  );
}
