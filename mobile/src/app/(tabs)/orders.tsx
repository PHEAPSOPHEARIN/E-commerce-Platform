import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import type { Order, Page } from '../../../../packages/shared/types';
import { date, t } from '../../i18n';
import { api, Button, money, optionText, styles, useStore } from '../../lib';

export default function Orders() {
  const { user } = useStore();
  const [orders, setOrders] = useState<Order[]>([]);
  const [message, setMessage] = useState('');

  useFocusEffect(
    useCallback(() => {
      setMessage('');
      if (!user) return setOrders([]);
      api<Page<Order>>('/orders/mine').then((found) => setOrders(found.items)).catch((e) => setMessage(e.message));
    }, [user]),
  );

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.pad}>
      {!user && <Button label={t('Log in to see your orders')} onPress={() => router.push('/login')} />}
      {user && !orders.length && !message && <Text style={styles.muted}>{t('No orders yet.')}</Text>}
      {message ? <Text style={styles.error}>{message}</Text> : null}
      {orders.map((order) => (
        <View style={styles.card} key={order.id}>
          <View style={styles.row}>
            <Text style={styles.bold}>{t('Order {number}', { number: order.number })}</Text>
            <Text>{t(order.status)}</Text>
          </View>
          {order.shopName ? <Text style={styles.muted}>{t('Sold by {shop}', { shop: order.shopName })}</Text> : null}
          <Text>{order.items.map((i) => `${[i.name, optionText(i.options)].filter(Boolean).join(' ')} × ${i.quantity}`).join(', ')}</Text>
          <View style={styles.row}>
            <Text style={styles.muted}>{date(order.createdAt)}</Text>
            <Text style={styles.price}>{money(order.totalCents)}</Text>
          </View>
          <Button
            light={order.status !== 'pending_payment'}
            label={t(order.status === 'pending_payment' ? 'Pay now' : 'View order')}
            onPress={() => router.push({ pathname: '/order/[number]', params: { number: order.number } })}
          />
        </View>
      ))}
    </ScrollView>
  );
}
