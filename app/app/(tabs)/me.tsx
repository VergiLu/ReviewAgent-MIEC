import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, LanguageSwitch } from '@/components';
import { ActionSheet } from '@/components/ActionSheet';
import { useLogout, useSession } from '@/hooks';
import { useI18n } from '@/i18n';
import { useUi } from '@/store/ui';
import { colors, layout } from '@/theme';

export default function MeScreen() {
  const { user } = useSession();
  const { t } = useI18n();
  const logout = useLogout();
  const { setSignedOutOffline } = useUi();
  const [confirm, setConfirm] = useState(false);
  if (!user) return null;
  const signOut = async () => {
    try {
      await logout.mutateAsync();
    } catch {
      setSignedOutOffline(true);
    }
  };
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.top}>
          <Text style={styles.title} accessibilityRole="header">
            {t('tabs.me')}
          </Text>
          <LanguageSwitch />
        </View>
        <Card style={styles.profile}>
          <View style={styles.avatar}>
            <Text style={styles.initial}>{Array.from(user.displayName)[0]?.toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1, gap: 5 }}>
            <Text style={styles.name}>{user.displayName}</Text>
            <Text style={styles.body}>{user.email}</Text>
          </View>
        </Card>
        <Card style={styles.row}>
          <Text style={styles.body}>{t('me.dailyHours')}</Text>
          <Text style={styles.value}>{t('me.dailyHoursValue', { hours: user.dailyHours })}</Text>
        </Card>
        <Button label={t('me.logout')} variant="secondary" onPress={() => setConfirm(true)} />
        {confirm && (
          <ActionSheet
            title={t('me.logoutConfirmTitle')}
            onClose={() => setConfirm(false)}
            busy={logout.isPending}
          >
            <Text style={styles.body}>{t('me.logoutConfirmBody')}</Text>
            <Button
              label={t('me.logoutConfirmCta')}
              loading={logout.isPending}
              onPress={() => void signOut()}
            />
          </ActionSheet>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  page: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
    padding: layout.screenPadding,
    paddingTop: 32,
    gap: 18,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: { fontSize: 32, fontWeight: '700', color: colors.text },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: { color: colors.primary, fontSize: 22, fontWeight: '700' },
  name: { fontSize: 19, fontWeight: '700', color: colors.text },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  value: { color: colors.primary, fontSize: 15, fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 23, color: colors.textSecondary, flexShrink: 1 },
});
