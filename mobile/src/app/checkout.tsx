import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { t } from '../i18n';
import { api, Button, Field, money, styles, useStore } from '../lib';

export default function Checkout() {
  const { user, cart, setCart } = useStore();
  const [shippingName, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function order() {
    setBusy(true);
    setMessage('');
    try {
      await api('/orders', 'POST', { shippingName, phone, address });
      setCart({ items: [], totalCents: 0 });
      router.dismissTo('/orders');
    } catch (error) {
      setMessage((error as Error).message);
      setBusy(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
      <Field label={t('Full name')} value={shippingName} onChangeText={setName} maxLength={100} />
      <Field label={t('Phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={30} />
      <Field label={t('Delivery address')} value={address} onChangeText={setAddress} multiline maxLength={500} />
      <View style={styles.row}>
        <Text>{t('Total')}</Text>
        <Text style={styles.price}>{money(cart.totalCents)}</Text>
      </View>
      {message ? <Text style={styles.error}>{message}</Text> : null}
      <Button label={t('Place order')} disabled={busy || !cart.items.length} onPress={order} />
    </ScrollView>
  );
}
