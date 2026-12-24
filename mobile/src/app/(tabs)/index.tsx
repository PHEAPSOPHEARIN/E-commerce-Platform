import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, Text, TextInput, View } from 'react-native';
import type { Page, Product } from '../../../../packages/shared/types';
import { t } from '../../i18n';
import { api, colors, money, styles, useStore } from '../../lib';

export default function Shop() {
  useStore(); // redraw when the language changes
  const [search, setSearch] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [message, setMessage] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let stale = false;
    api<Page<Product>>(`/products?pageSize=100&search=${encodeURIComponent(search)}`)
      .then((found) => {
        if (!stale) {
          setProducts(found.items);
          setMessage(found.total ? '' : 'No products found.');
        }
      })
      .catch((error) => !stale && setMessage(error.message));
    return () => {
      stale = true;
    };
  }, [search, reload]);

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={styles.pad}
      data={products}
      numColumns={2}
      columnWrapperStyle={{ gap: 12 }}
      keyExtractor={(product) => product.id}
      onRefresh={() => setReload(reload + 1)}
      refreshing={false}
      ListHeaderComponent={
        <View style={{ gap: 12 }}>
          <TextInput style={styles.input} placeholder={t('Search products…')} value={search} onChangeText={setSearch} />
          <View style={{ backgroundColor: colors.cream, borderRadius: 12, padding: 18, gap: 4 }}>
            <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 11 }}>{t('QUALITY. STYLE. EVERYDAY.')}</Text>
            <Text style={{ fontSize: 21, fontWeight: '800' }}>{t('Everything You Love,')}</Text>
            <Text style={{ fontSize: 21, fontWeight: '800', color: colors.accent }}>{t('All in One Place.')}</Text>
          </View>
          {message ? <Text style={styles.muted}>{t(message)}</Text> : null}
        </View>
      }
      renderItem={({ item }) => (
        <Pressable style={[styles.card, { flex: 1, maxWidth: '48.5%' }]} onPress={() => router.push(`/product/${item.id}`)}>
          <View style={styles.picture}><Text style={styles.letter}>{item.name[0]}</Text></View>
          <Text style={styles.bold} numberOfLines={1}>{item.name}</Text>
          <Text style={styles.muted}>{item.category}</Text>
          <Text style={styles.price}>
            {item.priceCents === item.maxPriceCents ? money(item.priceCents) : t('From {price}', { price: money(item.priceCents) })}
          </Text>
          {!item.stock && <Text style={styles.muted}>{t('Sold out')}</Text>}
        </Pressable>
      )}
    />
  );
}
