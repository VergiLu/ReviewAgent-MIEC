import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ErrorBanner } from '@/components';
import { useSessionBootstrap } from '@/hooks';
import { I18nProvider, useI18n } from '@/i18n';
import { readLocale, saveLocale } from '@/store/locale';
import { colors, layout } from '@/theme';

function SessionGate({ client }: { client: QueryClient }) {
  const { status, retry } = useSessionBootstrap(client);
  const { t } = useI18n();
  if (status === 'loading' || status === 'offline') {
    return (
      <View style={styles.gate}>
        {status === 'loading' ? (
          <ActivityIndicator
            accessibilityLabel={t('common.loading')}
            size="large"
            color={colors.primary}
          />
        ) : (
          <ErrorBanner message={t('auth.restoreFailed')} onRetry={retry} />
        )}
      </View>
    );
  }
  return (
    <Stack
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}
    />
  );
}

export default function RootLayout() {
  const [client] = useState(() => new QueryClient());
  const [initialLocale] = useState(readLocale);
  return (
    <SafeAreaProvider>
      <I18nProvider initialLocale={initialLocale} onLocaleChange={saveLocale}>
        <QueryClientProvider client={client}>
          <StatusBar style="dark" />
          <SessionGate client={client} />
        </QueryClientProvider>
      </I18nProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  gate: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: layout.screenPadding,
    backgroundColor: colors.background,
  },
});
