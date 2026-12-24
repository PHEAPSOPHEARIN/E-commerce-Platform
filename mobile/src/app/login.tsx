import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text } from 'react-native';
import type { AuthResponse } from '../../../packages/shared/types';
import { GoogleButton } from '../google';
import { t } from '../i18n';
import { api, Button, Field, styles, useStore } from '../lib';

export default function Login() {
  const { signIn } = useStore();
  const [register, setRegister] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');

  async function enter(session: AuthResponse) {
    await signIn(session);
    router.back();
  }

  async function submit() {
    setMessage('');
    try {
      const body = register ? { name, email, password } : { email, password };
      await enter(await api<AuthResponse>(register ? '/auth/register' : '/auth/login', 'POST', body));
    } catch (error) {
      setMessage((error as Error).message);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
      {register && <Field label={t('Name')} value={name} onChangeText={setName} />}
      <Field label={t('Email')} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
      <Field label={t('Password (8+ characters)')} value={password} onChangeText={setPassword} secureTextEntry />
      {message ? <Text style={styles.error}>{message}</Text> : null}
      <GoogleButton onSession={enter} onError={setMessage} />
      <Button label={t(register ? 'Create account' : 'Log in')} onPress={submit} />
      <Button light label={t(register ? 'I already have an account' : 'Create an account')} onPress={() => setRegister(!register)} />
    </ScrollView>
  );
}
