import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import type { Cart, Product } from '../../../../packages/shared/types';
import { t } from '../../i18n';
import { api, Button, money, optionText, styles, useStore } from '../../lib';

export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { cart, setCart } = useStore();
  const [product, setProduct] = useState<Product>();
  const [chosen, setChosen] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    api<Product>(`/products/${id}`).then(setProduct).catch((error) => setMessage(error.message));
  }, [id]);

  if (!product) return <Text style={styles.pad}>{message || t('Loading…')}</Text>;
  const variant =
    product.variants.find((v) => v.id === chosen) ?? product.variants.find((v) => v.stock) ?? product.variants[0];
  const stock = variant?.stock ?? 0;

  async function add(variantId: string) {
    const quantity = (cart.items.find((row) => row.variantId === variantId)?.quantity ?? 0) + 1;
    try {
      setCart(await api<Cart>('/cart/items', 'PUT', { variantId, quantity }));
      setMessage(t('Added to cart'));
    } catch (error) {
      setMessage((error as Error).message);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.pad}>
      <View style={styles.picture}><Text style={styles.letter}>{product.name[0]}</Text></View>
      <Text style={styles.muted}>{product.category}</Text>
      {product.shopName ? <Text style={styles.muted}>{t('Sold by {shop}', { shop: product.shopName })}</Text> : null}
      <Text style={{ fontSize: 24, fontWeight: '800' }}>{product.name}</Text>
      <Text style={styles.price}>{money(variant?.priceCents ?? product.priceCents)}</Text>
      <Text>{product.description}</Text>
      {product.variants.length > 1 && (
        <>
          <Text style={styles.bold}>{t('Choose one')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {product.variants.map((v) => (
              <Button
                key={v.id}
                light={v.id !== variant.id}
                label={optionText(v.options) || v.sku}
                onPress={() => { setChosen(v.id); setMessage(''); }}
              />
            ))}
          </View>
        </>
      )}
      <Text style={styles.muted}>{stock ? t('{count} in stock', { count: stock }) : t('Sold out')}</Text>
      <Button label={t('Add to cart')} disabled={!stock} onPress={() => add(variant.id)} />
      {message ? <Text>{message}</Text> : null}
    </ScrollView>
  );
}
