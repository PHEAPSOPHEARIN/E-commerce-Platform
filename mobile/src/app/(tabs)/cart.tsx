import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import type { Cart } from '../../../../packages/shared/types';
import { t } from '../../i18n';
import { api, Button, money, optionText, styles, useStore } from '../../lib';

export default function CartScreen() {
  const { user, cart, setCart } = useStore();
  const [message, setMessage] = useState('');
  const change = (request: Promise<Cart>) => {
    setMessage('');
    request.then(setCart).catch((error) => setMessage(error.message));
  };
  const set = (variantId: string, quantity: number) => change(api('/cart/items', 'PUT', { variantId, quantity }));

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.pad}>
      {!cart.items.length && <Text style={styles.muted}>{t('Your cart is empty.')}</Text>}
      {message ? <Text style={styles.error}>{message}</Text> : null}
      {cart.items.map((item) => (
        <View style={styles.card} key={item.variantId}>
          <View style={styles.row}>
            <Text style={[styles.bold, { flexShrink: 1 }]}>{item.name}</Text>
            <Text style={styles.price}>{money(item.quantity * item.priceCents)}</Text>
          </View>
          {item.shopName ? <Text style={styles.muted}>{t('Sold by {shop}', { shop: item.shopName })}</Text> : null}
          <Text style={styles.muted}>
            {[optionText(item.options), t('{price} each', { price: money(item.priceCents) })].filter(Boolean).join(' · ')}
          </Text>
          <View style={styles.row}>
            <View style={styles.row}>
              <Button light label="−" disabled={item.quantity <= 1} onPress={() => set(item.variantId, item.quantity - 1)} />
              <Text>{item.quantity}</Text>
              <Button light label="+" disabled={item.quantity >= item.stock} onPress={() => set(item.variantId, item.quantity + 1)} />
            </View>
            <Button light label={t('Remove')} onPress={() => change(api(`/cart/items/${item.variantId}`, 'DELETE'))} />
          </View>
        </View>
      ))}
      {cart.items.length > 0 && (
        <>
          {cart.shippingCents > 0 && (
            <View style={styles.row}>
              <Text>{t('Shipping')}</Text>
              <Text>{money(cart.shippingCents)}</Text>
            </View>
          )}
          <View style={styles.row}>
            <Text>{t('Total')}</Text>
            <Text style={styles.price}>{money(cart.totalCents)}</Text>
          </View>
          <Button
            label={t(user ? 'Checkout' : 'Log in to check out')}
            onPress={() => router.push(user ? '/checkout' : '/login')}
          />
        </>
      )}
    </ScrollView>
  );
}
