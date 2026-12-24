import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import type { AuthResponse } from '../../packages/shared/types';
import { t } from './i18n';
import { api } from './lib';

const IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;

// Google sign-in is native code, which Expo Go and the web preview do not have.
// Loading the library there would crash, so it is only loaded in a real build.
const available = Platform.OS !== 'web' && Constants.executionEnvironment !== 'storeClient' && (Platform.OS !== 'ios' || !!IOS_CLIENT_ID);
const library: typeof import('react-native-nitro-google-signin') | null = available ? require('react-native-nitro-google-signin') : null;

/** "Sign in with Google". Shows nothing until GOOGLE_CLIENT_ID is set on the API. */
export function GoogleButton({ onSession, onError }: { onSession: (session: AuthResponse) => Promise<void>; onError: (message: string) => void }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!library) return;
    api<{ clientId: string | null }>('/auth/google')
      .then(({ clientId }) => {
        if (!clientId) return;
        // The website's client ID, so the server gets a token it accepts.
        library.GoogleOneTapSignIn.configure({ webClientId: clientId, iosClientId: IOS_CLIENT_ID });
        setReady(true);
      })
      .catch(() => {});
  }, []);

  if (!library || !ready) return null;
  const { GoogleOneTapSignIn, GoogleSignInButton } = library;

  // Closing Google's window calls neither this nor the error handler.
  async function signIn({ idToken }: { idToken: string }) {
    onError('');
    try {
      // The app keeps its own session. Forgetting Google's lets the next person choose an account.
      await GoogleOneTapSignIn.signOut();
      await onSession(await api<AuthResponse>('/auth/google', 'POST', { credential: idToken }));
    } catch (error) {
      onError((error as Error).message);
    }
  }

  return (
    <View style={{ alignItems: 'center' }}>
      <GoogleSignInButton
        size="wide"
        colorScheme="light"
        disabled={false}
        signInBehavior="buttonFlow"
        onSignInSuccess={signIn}
        onSignInError={(error) => {
          console.warn('Google sign-in:', error);
          onError(t('Google sign-in failed'));
        }}
      />
    </View>
  );
}
