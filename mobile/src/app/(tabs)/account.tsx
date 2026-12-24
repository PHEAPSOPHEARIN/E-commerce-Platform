import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { t } from '../../i18n';
import { Button, styles, useStore } from '../../lib';

export default function Account() {
  const { user, signOut, lang, switchLanguage } = useStore();
  return (
    <View style={[styles.screen, styles.pad]}>
      {user ? (
        <>
          <Text style={styles.price}>{user.name}</Text>
          <Text style={styles.muted}>{user.email}</Text>
          <Button light label={t('Log out')} onPress={signOut} />
        </>
      ) : (
        <Button label={t('Log in or register')} onPress={() => router.push('/login')} />
      )}
      <Button light label={lang === 'km' ? 'English' : 'ខ្មែរ'} onPress={switchLanguage} />
    </View>
  );
}
