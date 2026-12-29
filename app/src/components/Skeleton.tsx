import React, { useEffect, useRef } from 'react';
import {
  Animated,
  StyleSheet,
  type DimensionValue,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { colors, motion, opacity, radii } from '../theme';
import { useReducedMotion } from './useReducedMotion';

export interface SkeletonProps {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  tone?: 'default' | 'subtle';
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * 骨架屏占位。
 *
 * - 对读屏隐藏，避免把加载占位念给用户；
 * - 开启「减少动态效果」时停止脉冲，保持静态；
 * - 建议整屏骨架按真实布局拼装，避免加载完成时内容跳动。
 */
export function Skeleton({
  width = '100%',
  height = 16,
  radius = radii.sm,
  tone = 'default',
  style,
  testID,
}: SkeletonProps) {
  const pulse = useRef(new Animated.Value(opacity.skeletonMin)).current;
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (reduceMotion) {
      pulse.stopAnimation();
      pulse.setValue(0.85);
      return;
    }

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: opacity.skeletonMax,
          duration: motion.skeletonPulse,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: opacity.skeletonMin,
          duration: motion.skeletonPulse,
          useNativeDriver: true,
        }),
      ]),
    );

    loop.start();
    return () => loop.stop();
  }, [pulse, reduceMotion]);

  return (
    <Animated.View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={testID}
      style={[
        styles.base,
        {
          width,
          height,
          borderRadius: radius,
          backgroundColor: tone === 'subtle' ? colors.skeletonHighlight : colors.skeleton,
          opacity: pulse,
        },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  base: {
    overflow: 'hidden',
  },
});
