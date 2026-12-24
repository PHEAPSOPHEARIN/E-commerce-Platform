import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, ScrollView, Text, View } from 'react-native';
import type { OrderToPay } from '../../../../packages/shared/types';
import { t } from '../../i18n';
import { api, Button, money, optionText, reachable, styles, useStore } from '../../lib';

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.muted}>{label}</Text>
      <Text selectable style={[styles.bold, { flexShrink: 1 }]}>{value}</Text>
    </View>
  );
}

/** One order: what to pay, the QR code and the receipt upload. */
export default function OrderScreen() {
  const { number } = useLocalSearchParams<{ number: string }>();
  const { user } = useStore();
  const [order, setOrder] = useState<OrderToPay>();
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // Reads again now and then, to show the shop's answer and the time left.
  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      let stale = false;
      const load = () => {
        setNow(Date.now());
        api<OrderToPay>(`/orders/${encodeURIComponent(number)}`)
          .then((found) => !stale && setOrder(found))
          .catch((error) => !stale && setMessage(error.message));
      };
      load();
      const timer = setInterval(load, 30_000);
      return () => {
        stale = true;
        clearInterval(timer);
      };
    }, [user, number]),
  );

  async function choose() {
    // Lower quality keeps a phone photo well under the 5 MB limit.
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
    if (!result.canceled) setPhoto(result.assets[0]);
  }

  async function send(asset: ImagePicker.ImagePickerAsset) {
    setBusy(true);
    setMessage('');
    try {
      const form = new FormData();
      // The browser gives the file itself; a phone gives its address.
      form.append('slip', asset.file ?? (new File(asset.uri) as unknown as Blob));
      setOrder(await api<OrderToPay>(`/orders/${encodeURIComponent(number)}/slip`, 'POST', form));
      setPhoto(undefined);
    } catch (error) {
      setMessage((error as Error).message);
    }
    setBusy(false);
  }

  if (!user) return <View style={styles.pad}><Button label={t('Log in to see your orders')} onPress={() => router.push('/login')} /></View>;
  if (!order) return <Text style={[styles.pad, message ? styles.error : styles.muted]}>{message || t('Loading…')}</Text>;

  const waiting = order.slip?.status === 'submitted';
  const left = order.expiresAt ? Math.max(0, Math.floor((new Date(order.expiresAt).getTime() - now) / 60_000)) : null;
  const canSend = order.status === 'pending_payment' && !waiting && left !== 0;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.pad}>
      <View style={styles.card}>
        <Text style={styles.bold}>{t('Order {number}', { number: order.number })}</Text>
        {order.shopName ? <Text style={styles.muted}>{t('Sold by {shop}', { shop: order.shopName })}</Text> : null}
        {order.items.map((item) => (
          <Line key={item.id} label={`${[item.name, optionText(item.options)].filter(Boolean).join(' ')} × ${item.quantity}`} value={money(item.priceCents * item.quantity)} />
        ))}
        <Line label={t('Shipping')} value={money(order.shippingCents)} />
        <Line label={t('Total')} value={money(order.totalCents)} />
        <Text>{t(order.status)}</Text>
      </View>

      {order.status === 'pending_payment' && (
        <View style={styles.card}>
          <Text style={styles.price}>{t(order.qrUrl ? 'Pay by QR code' : 'Pay by bank transfer')}</Text>
          {order.qrUrl ? (
            <>
              <Image source={{ uri: reachable(order.qrUrl) }} style={{ width: 260, height: 260, alignSelf: 'center' }} resizeMode="contain" />
              <Text style={styles.muted}>{t('Scan with your banking app, enter the exact amount, then upload the receipt below.')}</Text>
              <Text style={styles.muted}>{t('On this phone: save the QR code with a screenshot, then open it from your banking app.')}</Text>
            </>
          ) : null}
          {order.bank ? (
            <>
              <Line label={t('Bank')} value={order.bank.name} />
              <Line label={t('Account name')} value={order.bank.accountName} />
              <Line label={t('Account number')} value={order.bank.accountNumber} />
            </>
          ) : !order.qrUrl ? (
            <Text style={styles.error}>{t('The shop has not added its bank account yet. Please contact the shop.')}</Text>
          ) : null}
          <Line label={t('Amount to transfer')} value={money(order.totalCents)} />
          <Line label={t('Order number')} value={order.number} />
          {!waiting && left !== null && (
            <Text>{left ? t('Time left to pay: {hours} h {minutes} min', { hours: Math.floor(left / 60), minutes: left % 60 }) : t('The time to pay is over. This order will be cancelled.')}</Text>
          )}
          <Text style={styles.muted}>{t('Never share your bank password, PIN or OTP with anyone.')}</Text>
        </View>
      )}

      {waiting && <Text style={styles.card}>{t('Your slip is being checked. We will update this page.')}</Text>}
      {canSend && order.slip?.status === 'failed' && <Text style={styles.error}>{t('Your slip was not accepted: {reason}', { reason: order.slip.rejectReason ?? '' })}</Text>}
      {order.status === 'paid' && <Text style={styles.card}>{t('Payment received. Thank you!')}</Text>}

      {canSend && (
        <>
          {photo && <Image source={{ uri: photo.uri }} style={{ width: '100%', height: 220 }} resizeMode="contain" />}
          <Button light label={t('Choose receipt photo')} disabled={busy} onPress={choose} />
          {photo && <Button label={t(busy ? 'Sending…' : 'Send slip')} disabled={busy} onPress={() => send(photo)} />}
        </>
      )}
      {message ? <Text style={styles.error}>{message}</Text> : null}
    </ScrollView>
  );
}
