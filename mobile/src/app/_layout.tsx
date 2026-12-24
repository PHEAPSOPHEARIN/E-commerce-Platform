import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { t } from '../i18n';
import { colors, Provider, useStore } from '../lib';

function Screens() {
  useStore(); // redraw the titles when the language changes
  return (
    <Stack screenOptions={{ headerTintColor: colors.ink }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="product/[id]" options={{ title: t('Product') }} />
      <Stack.Screen name="checkout" options={{ title: t('Checkout') }} />
      <Stack.Screen name="order/[number]" options={{ title: t('Order') }} />
      <Stack.Screen name="login" options={{ title: t('Log in'), presentation: 'modal' }} />
    </Stack>
  );
}

export default function Layout() {
  return (
    <Provider>
      <StatusBar style="dark" />
      <Screens />
    </Provider>
  );
}
