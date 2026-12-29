import Ionicons from '@expo/vector-icons/Ionicons';
import { loginRequestSchema, strongPasswordSchema } from '@review-agent/shared';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError } from '@/api/apiClient';
import { Button, ErrorBanner, Input, LanguageSwitch } from '@/components';
import { useLogin, useRegister } from '@/hooks';
import { useI18n } from '@/i18n';
import { getErrorMessage } from '@/screens/errorMessages';
import { useUi } from '@/store/ui';
import { colors, radii, shadows } from '@/theme';

function Strength({ password }: { password: string }) {
  const { t } = useI18n();
  const score = !strongPasswordSchema.safeParse(password).success
    ? 1
    : password.length >= 10
      ? 3
      : 2;
  const level = t(
    score === 1 ? 'auth.strengthWeak' : score === 2 ? 'auth.strengthMedium' : 'auth.strengthStrong',
  );
  const tint = score === 1 ? colors.danger : score === 2 ? colors.warningStrong : colors.accent;
  return (
    <View
      style={styles.strength}
      accessible
      accessibilityLabel={t('auth.passwordStrengthLabel', { level })}
    >
      {[1, 2, 3].map((i) => (
        <View
          key={i}
          style={[styles.bar, { backgroundColor: i <= score ? tint : colors.divider }]}
        />
      ))}
      <Text style={{ fontSize: 12, color: tint }}>
        {t('auth.passwordStrengthLabel', { level })}
      </Text>
    </View>
  );
}

export default function LoginScreen() {
  const { t, locale } = useI18n();
  const { width } = useWindowDimensions();
  const wide = width >= 920;
  const [creating, setCreating] = useState(false);
  const [visible, setVisible] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const { signedOutOffline, setSignedOutOffline } = useUi();
  const login = useLogin();
  const register = useRegister();
  const {
    control,
    handleSubmit,
    reset,
    getValues,
    formState: { isSubmitting },
  } = useForm({
    mode: 'onBlur',
    defaultValues: { displayName: '', email: '', password: '' },
  });
  const submit = handleSubmit(async ({ displayName, email, password }) => {
    setFailure(null);
    setSignedOutOffline(false);
    try {
      if (creating) await register.mutateAsync({ displayName, email, password });
      else await login.mutateAsync({ email, password });
    } catch (error) {
      setFailure(error);
    }
  });
  function selectMode(next: boolean) {
    if (next === creating || isSubmitting) return;
    reset({ email: getValues('email'), password: '', displayName: '' });
    setVisible(false);
    setFailure(null);
    setCreating(next);
  }
  const errorMessage =
    failure instanceof ApiError && failure.code === 'EMAIL_TAKEN'
      ? t('auth.emailTaken')
      : failure instanceof ApiError && failure.code === 'INVALID_CREDENTIALS'
        ? t('auth.invalidCredentials')
        : failure instanceof ApiError && failure.message === 'Could not save session'
          ? t('auth.storage')
          : getErrorMessage(failure, t);
  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.screen}
      >
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.container}>
          <View style={[styles.top, { maxWidth: wide ? 1000 : 460 }]}>
            <View style={styles.brand}>
              <View style={styles.mark}>
                <Ionicons name="calendar-clear-outline" size={23} color={colors.onPrimary} />
                <View style={styles.markDot} />
              </View>
              <Text style={styles.brandName}>ReviewAgent</Text>
            </View>
            <LanguageSwitch />
          </View>
          <View style={[styles.body, wide && styles.bodyWide]}>
            <View style={wide ? styles.wideIntro : styles.intro}>
              {locale === 'zh' && <Text style={styles.kicker}>{t('auth.eyebrow')}</Text>}
              <Text accessibilityRole="header" style={[styles.title, wide && styles.wideTitle]}>
                {t('auth.titleLine1')}
                {wide || locale === 'en' ? '\n' : ''}
                <Text style={{ color: colors.accent }}>{t('auth.titleLine2')}</Text>
              </Text>
              <Text style={styles.subtitle}>{t('auth.subtitle')}</Text>
              {wide && (
                <View
                  style={styles.week}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                >
                  {[4, 2, 5, 3, 1, 4, 2].map((n, i) => (
                    <View key={i} style={styles.day}>
                      {[0, 1, 2, 3, 4].map((h) => (
                        <View
                          key={h}
                          style={[
                            styles.block,
                            {
                              backgroundColor:
                                h < n
                                  ? i % 3 === 1
                                    ? colors.accent
                                    : colors.primary
                                  : colors.primarySoft,
                            },
                          ]}
                        />
                      ))}
                    </View>
                  ))}
                </View>
              )}
            </View>
            <View style={[styles.panel, wide && styles.widePanel]}>
              <View style={styles.modeRow}>
                {[false, true].map((next) => (
                  <Pressable
                    key={String(next)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: creating === next }}
                    onPress={() => selectMode(next)}
                    style={[styles.tab, creating === next && styles.selected]}
                  >
                    <Text style={[styles.tabText, creating === next && styles.selectedText]}>
                      {t(next ? 'auth.registerTab' : 'auth.loginTab')}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {!!failure && <ErrorBanner message={errorMessage} />}
              {signedOutOffline && <ErrorBanner tone="warning" message={t('me.logoutOffline')} />}
              {creating && (
                <Controller
                  name="displayName"
                  control={control}
                  shouldUnregister
                  rules={{ validate: (v) => v.trim().length > 0 }}
                  render={({ field, fieldState }) => (
                    <Input
                      label={t('auth.displayName')}
                      value={field.value}
                      editable={!isSubmitting}
                      maxLength={80}
                      onChangeText={field.onChange}
                      onBlur={field.onBlur}
                      ref={field.ref}
                      autoComplete="name"
                      textContentType="name"
                      error={fieldState.invalid ? t('auth.displayNameRequired') : null}
                    />
                  )}
                />
              )}
              <Controller
                name="email"
                control={control}
                rules={{ validate: (v) => loginRequestSchema.shape.email.safeParse(v).success }}
                render={({ field, fieldState }) => (
                  <Input
                    label={t('auth.email')}
                    value={field.value}
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                    ref={field.ref}
                    editable={!isSubmitting}
                    keyboardType="email-address"
                    autoComplete="email"
                    textContentType="emailAddress"
                    placeholder="name@example.com"
                    autoCapitalize="none"
                    autoCorrect={false}
                    error={
                      fieldState.invalid
                        ? t(field.value.trim() ? 'auth.emailInvalid' : 'auth.emailRequired')
                        : null
                    }
                  />
                )}
              />
              <Controller
                name="password"
                control={control}
                rules={{
                  validate: (v) =>
                    (creating ? strongPasswordSchema : loginRequestSchema.shape.password).safeParse(
                      v,
                    ).success,
                }}
                render={({ field, fieldState }) => (
                  <View style={{ gap: 8 }}>
                    <Input
                      label={t('auth.password')}
                      value={field.value}
                      onChangeText={field.onChange}
                      onBlur={field.onBlur}
                      ref={field.ref}
                      editable={!isSubmitting}
                      secureTextEntry={!visible}
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoComplete={creating ? 'new-password' : 'current-password'}
                      textContentType={creating ? 'newPassword' : 'password'}
                      maxLength={128}
                      returnKeyType="done"
                      onSubmitEditing={() => void submit()}
                      helperText={creating ? t('auth.passwordHelper') : undefined}
                      error={
                        fieldState.invalid
                          ? t(field.value ? 'auth.passwordWeak' : 'auth.passwordRequired')
                          : null
                      }
                      rightAccessory={
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={t(visible ? 'auth.hideLabel' : 'auth.showLabel')}
                          accessibilityState={{ checked: visible }}
                          onPress={() => setVisible((v) => !v)}
                          style={styles.eye}
                        >
                          <Ionicons
                            name={visible ? 'eye-off-outline' : 'eye-outline'}
                            color={colors.textSecondary}
                            size={21}
                          />
                        </Pressable>
                      }
                    />
                    {creating && field.value.length > 0 && <Strength password={field.value} />}
                  </View>
                )}
              />
              <Button
                fullWidth
                size="lg"
                label={
                  creating
                    ? t(isSubmitting ? 'auth.registerLoading' : 'auth.registerButton')
                    : t(isSubmitting ? 'auth.loginLoading' : 'auth.loginButton')
                }
                loading={isSubmitting}
                onPress={() => void submit()}
              />
              <View style={styles.privacy}>
                <Ionicons name="lock-closed-outline" color={colors.textMuted} size={14} />
                <Text style={styles.small}>{t('auth.privacy')}</Text>
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  container: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 32,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
  },
  brand: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  mark: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  markDot: {
    position: 'absolute',
    width: 6,
    height: 6,
    borderRadius: 2,
    top: 17,
    left: 15,
    backgroundColor: colors.accentSoft,
  },
  brandName: { fontWeight: '700', fontSize: 16, color: colors.primary, letterSpacing: -0.3 },
  body: { width: '100%', maxWidth: 460, gap: 28, paddingTop: 36 },
  bodyWide: {
    maxWidth: 1000,
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 48,
    paddingVertical: 50,
  },
  intro: { gap: 8 },
  wideIntro: { flex: 1, gap: 14 },
  kicker: { fontSize: 11, letterSpacing: 1.6, fontWeight: '700', color: colors.accent },
  title: {
    fontSize: 32,
    lineHeight: 42,
    fontWeight: '700',
    color: colors.primary,
    letterSpacing: -0.5,
  },
  wideTitle: { fontSize: 56, lineHeight: 68, letterSpacing: -1.4 },
  subtitle: { fontSize: 16, lineHeight: 24, color: colors.textSecondary },
  week: { flexDirection: 'row', gap: 7, marginTop: 24, maxWidth: 342 },
  day: { flex: 1, flexDirection: 'column-reverse', gap: 6 },
  block: { height: 13, borderRadius: 4 },
  panel: {
    backgroundColor: colors.surface,
    gap: 18,
    padding: 20,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.divider,
    ...shadows.sm,
  },
  widePanel: { width: 432, padding: 32, gap: 22, ...shadows.md },
  modeRow: { flexDirection: 'row', marginBottom: 4 },
  tab: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    minHeight: 46,
    borderBottomWidth: 2,
    borderColor: colors.divider,
  },
  selected: { borderColor: colors.primary },
  tabText: { fontSize: 16, fontWeight: '500', color: colors.textMuted },
  selectedText: { fontWeight: '700', color: colors.primary },
  eye: { alignItems: 'center', justifyContent: 'center', minHeight: 44, width: 44 },
  privacy: { flexDirection: 'row', gap: 6, alignItems: 'flex-start', justifyContent: 'center' },
  small: { color: colors.textMuted, fontSize: 12, lineHeight: 18, flexShrink: 1 },
  strength: { flexDirection: 'row', gap: 5, alignItems: 'center' },
  bar: { height: 4, flex: 1, borderRadius: 3 },
});
