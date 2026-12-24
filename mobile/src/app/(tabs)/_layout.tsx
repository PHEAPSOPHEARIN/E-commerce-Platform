import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { t } from '../../i18n';
import { colors, useStore } from '../../lib';

const icon = (symbol: string) => ({ color }: { color: unknown }) => <Text style={{ color: color as string, fontSize: 18 }}>{symbol}</Text>;

export default function TabLayout() {
  const count = useStore().cart.items.reduce((sum, item) => sum + item.quantity, 0);
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: colors.ink, tabBarInactiveTintColor: colors.muted }}>
      <Tabs.Screen name="index" options={{ title: 'ShopKH', tabBarLabel: t('Shop'), tabBarIcon: icon('⌂') }} />
      <Tabs.Screen name="cart" options={{ title: t('Cart'), tabBarIcon: icon('▣'), tabBarBadge: count || undefined }} />
      <Tabs.Screen name="orders" options={{ title: t('Orders'), tabBarIcon: icon('☰') }} />
      <Tabs.Screen name="account" options={{ title: t('Account'), tabBarIcon: icon('◉') }} />
    </Tabs>
  );
}
