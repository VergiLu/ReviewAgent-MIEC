import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/**
 * 读取并订阅系统的「减少动态效果」设置。
 * 组件在 reduceMotion=true 时应跳过非必要动画。
 */
export function useReducedMotion(): boolean {
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let active = true;

    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) setReduceMotion(enabled);
      })
      .catch(() => {
        // 读取失败按正常动画处理。
      });

    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      setReduceMotion,
    );

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  return reduceMotion;
}
