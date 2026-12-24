import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import type { Cart, Product } from '../../../../packages/shared/types';
import { t } from '../../i18n';
import { api, Button, money, styles, useStore } from '../../lib';

export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, cart, setCart } = useStore();
  const [product, setProduct] = useState<Product>();
  const [message, setMessage] = useState('');

  useEffect(() => {
    api<Product>(`/products/${id}`).then(setProduct).catch((error) => setMessage(error.message));
  }, [id]);

  if (!product) return <Text style={styles.pad}>{message || t('Loading…')}</Text>;

  async function add(item: Product) {
    if (!user) return router.push('/login');
    const quantity = (cart.items.find((row) => row.productId === item.id)?.quantity ?? 0) + 1;
    try {
      setCart(await api<Cart>('/cart/items', 'PUT', { productId: item.id, quantity }));
      setMessage(t('Added to cart'));
    } catch (error) {
      setMessage((error as Error).message);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.pad}>
      <View style={styles.picture}><Text style={styles.letter}>{product.name[0]}</Text></View>
      <Text style={styles.muted}>{product.category}</Text>
      <Text style={{ fontSize: 24, fontWeight: '800' }}>{product.name}</Text>
      <Text style={styles.price}>{money(product.salePriceCents ?? product.priceCents)}</Text>
      {product.salePriceCents !== null && <Text style={[styles.muted, styles.struck]}>{money(product.priceCents)}</Text>}
      <Text>{product.description}</Text>
      <Text style={styles.muted}>{product.stock ? t('{count} in stock', { count: product.stock }) : t('Sold out')}</Text>
      <Button label={t('Add to cart')} disabled={!product.stock} onPress={() => add(product)} />
      {message ? <Text>{message}</Text> : null}
    </ScrollView>
  );
}
