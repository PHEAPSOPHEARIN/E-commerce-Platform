// Adds to app.json what depends on your own Google project.
// Android needs nothing here. iOS needs the app's URL scheme, which is its
// client ID written backwards.
module.exports = ({ config }) => {
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  if (!iosClientId) return config;
  const iosUrlScheme = iosClientId.split('.').reverse().join('.');
  return { ...config, plugins: [...config.plugins, ['react-native-nitro-google-signin', { iosUrlScheme }]] };
};
