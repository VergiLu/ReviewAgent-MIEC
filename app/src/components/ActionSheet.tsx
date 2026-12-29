import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../i18n';
import { colors, layout, radii } from '../theme';
import { Button } from './Button';

interface Props {
  title: string;
  onClose: () => void;
  busy?: boolean;
  children: ReactNode;
}

export function ActionSheet({ title, onClose, busy, children }: Props) {
  const { t } = useI18n();
  const { width } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const wide = width >= 640;
  return (
    <Modal
      transparent
      visible
      animationType="fade"
      onRequestClose={() => {
        if (!busy) onClose();
      }}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.layer, wide && { justifyContent: 'center' }]}
      >
        <Pressable
          accessible={false}
          disabled={busy}
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            wide ? { borderRadius: radii.xl } : { paddingBottom: Math.max(20, bottom) },
          ]}
        >
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.inner}>
            <View style={styles.row}>
              <Text accessibilityRole="header" style={styles.title}>
                {title}
              </Text>
              <Button
                label={t('common.cancel')}
                variant="ghost"
                size="sm"
                disabled={busy}
                onPress={onClose}
              />
            </View>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
const styles = StyleSheet.create({
  layer: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  sheet: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
    maxHeight: '93%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
  },
  inner: { gap: 16, padding: 22 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { color: colors.text, fontSize: 21, lineHeight: 30, fontWeight: '700', flexShrink: 1 },
});
