import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Chip } from './Chip';
import { useReducedMotion } from './useReducedMotion';
import { colors, motion, radii, shadows, spacing, typography } from '../theme';
import { useI18n } from '../i18n';

export interface FlashcardProps {
  /** 正面：问题 / 概念。 */
  front: string;
  /** 背面：要点。 */
  back: string;
  /** 1-based 来源页码，来自 review 接口。 */
  sourcePage: number;
  /** 受控翻转状态；不传则由组件内部管理。 */
  flipped?: boolean;
  initialFlipped?: boolean;
  /** 翻转目标变化时回调，便于上层同步状态或做埋点。 */
  onFlipChange?: (flipped: boolean) => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * 复习翻卡（纯展示组件，无网络逻辑）。
 *
 * 供成员 C 在屏幕 6 直接复用：
 * - 正面展示问题/概念，背面展示要点与「来源 · 第 N 页」；
 * - 支持受控 / 非受控翻转；
 * - 整个卡片是一个可访问按钮，读屏会读出当前面内容与操作提示；
 * - 卡片高度随内容自适应，触发翻转时在 90° 处切换内容。
 */
export function Flashcard({
  front,
  back,
  sourcePage,
  flipped,
  initialFlipped = false,
  onFlipChange,
  disabled = false,
  style,
  testID,
}: FlashcardProps) {
  const isControlled = flipped !== undefined;
  const [internalFlipped, setInternalFlipped] = useState(initialFlipped);
  const currentFlipped = isControlled ? Boolean(flipped) : internalFlipped;
  const [shownBack, setShownBack] = useState(currentFlipped);
  const reduceMotion = useReducedMotion();
  const { t } = useI18n();

  const rotation = useRef(new Animated.Value(0)).current;
  const animating = useRef(false);
  const targetRef = useRef(currentFlipped);
  targetRef.current = currentFlipped;

  const animateToRef = useRef<(toBack: boolean) => void>(() => {});

  const animateTo = useCallback(
    (toBack: boolean) => {
      if (animating.current) return;

      if (reduceMotion) {
        rotation.stopAnimation();
        rotation.setValue(0);
        setShownBack(toBack);
        return;
      }

      animating.current = true;

      Animated.timing(rotation, {
        toValue: 1,
        duration: motion.flipHalf,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }).start(() => {
        setShownBack(toBack);
        rotation.setValue(-1);

        Animated.timing(rotation, {
          toValue: 0,
          duration: motion.flipReturn,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }).start(() => {
          animating.current = false;
          const latest = targetRef.current;
          if (latest !== toBack) {
            animateToRef.current(latest);
          }
        });
      });
    },
    [reduceMotion, rotation],
  );

  animateToRef.current = animateTo;

  useEffect(() => {
    if (currentFlipped !== shownBack) {
      animateTo(currentFlipped);
    }
  }, [animateTo, currentFlipped, shownBack]);

  const handlePress = useCallback(() => {
    if (disabled || animating.current) return;

    const next = !currentFlipped;
    if (!isControlled) {
      setInternalFlipped(next);
    }
    onFlipChange?.(next);
  }, [currentFlipped, disabled, isControlled, onFlipChange]);

  const rotateY = rotation.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: ['-90deg', '0deg', '90deg'],
  });

  const accessibilityLabel = shownBack
    ? t('flashcard.a11yBack', { back, page: sourcePage })
    : t('flashcard.a11yFront', { front });

  return (
    <Pressable
      accessible
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={handlePress}
      testID={testID}
      style={({ pressed }) => [style, pressed && !disabled && styles.pressed]}
    >
      <Animated.View
        style={[
          styles.card,
          {
            transform: [{ perspective: 1000 }, { rotateY }],
          },
        ]}
      >
        {shownBack ? (
          <>
            <View style={styles.topRow}>
              <Text style={styles.kicker}>{t('flashcard.backKicker')}</Text>
              <Chip
                label={t('flashcard.source', { page: sourcePage })}
                tone="primary"
              />
            </View>
            <Text style={styles.backText}>{back}</Text>
            <Text style={styles.hint}>{t('flashcard.hintBack')}</Text>
          </>
        ) : (
          <>
            <View style={styles.topRow}>
              <Text style={styles.kicker}>{t('flashcard.frontKicker')}</Text>
            </View>
            <Text style={styles.frontText}>{front}</Text>
            <Text style={styles.hint}>{t('flashcard.hintFront')}</Text>
          </>
        )}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 260,
    justifyContent: 'space-between',
    padding: spacing[5],
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...shadows.md,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing[5],
  },
  kicker: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.caption,
    lineHeight: typography.lineHeights.caption,
    fontWeight: typography.weights.bold,
    letterSpacing: 1,
    color: colors.primary,
  },
  frontText: {
    marginBottom: spacing[6],
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.h2,
    lineHeight: 32,
    fontWeight: typography.weights.semibold,
    color: colors.text,
  },
  backText: {
    marginBottom: spacing[6],
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.body,
    lineHeight: 26,
    color: colors.text,
  },
  hint: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.caption,
    lineHeight: typography.lineHeights.caption,
    color: colors.textMuted,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.97,
  },
});
