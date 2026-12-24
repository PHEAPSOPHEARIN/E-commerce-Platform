import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import type { Cart } from '../../../../packages/shared/types';
import { t } from '../../i18n';
import { api, Button, money, styles, useStore } from '../../lib';

export default function CartScreen() {
  const { user, cart, setCart } = useStore();
  const [message, setMessage] = useState('');
  const change = (request: Promise<Cart>) => {
    setMessage('');
    request.then(setCart).catch((error) => setMessage(error.message));
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.pad}>
      {!user && <Button label={t('Log in to see your cart')} onPress={() => router.push('/login')} />}
      {user && !cart.items.length && <Text style={styles.muted}>{t('Your cart is empty.')}</Text>}
      {message ? <Text style={styles.error}>{message}</Text> : null}
      {cart.items.map(({ productId, quantity, product }) => (
        <View style={styles.card} key={productId}>
          <View style={styles.row}>
            <Text style={styles.bold}>{product.name}</Text>
            <Text style={styles.price}>{money(quantity * (product.salePriceCents ?? product.priceCents))}</Text>
          </View>
          <View style={styles.row}>
            <View style={styles.row}>
              <Button light label="−" disabled={quantity <= 1} onPress={() => change(api('/cart/items', 'PUT', { productId, quantity: quantity - 1 }))} />
              <Text>{quantity}</Text>
              <Button light label="+" onPress={() => change(api('/cart/items', 'PUT', { productId, quantity: quantity + 1 }))} />
            </View>
            <Button light label={t('Remove')} onPress={() => change(api(`/cart/items/${productId}`, 'DELETE'))} />
          </View>
        </View>
      ))}
      {cart.items.length > 0 && (
        <>
          <View style={styles.row}>
            <Text>{t('Total')}</Text>
            <Text style={styles.price}>{money(cart.totalCents)}</Text>
          </View>
          <Button label={t('Checkout')} onPress={() => router.push('/checkout')} />
        </>
      )}
    </ScrollView>
  );
}
