import { Platform } from 'react-native';

/**
 * Sprint 0 设计 Token（Light）。
 *
 * 约束：
 * - 正文/标签类文字对比度 ≥ 4.5:1（见 docs/design/8屏线框规范.md 的对比度表）；
 * - 交互控件边框使用 borderControl（≥ 3:1），装饰性分隔线使用 border/divider；
 * - 状态不得只靠颜色表达，组件同时给出文字或图标；
 * - 深色模式属于 P2，本 Token 暂不包含。
 */
export const colors = {
  // 品牌
  primary: '#1E3A5F',
  primaryPressed: '#152C48',
  primarySoft: '#E8EEF7',
  onPrimary: '#FFFFFF',
  accent: '#0F766E',
  accentSoft: '#CCFBF1',
  focus: '#2563EB',

  // 文字
  text: '#14243B',
  textSecondary: '#475569',
  textMuted: '#5E6A7D',
  textPlaceholder: '#6B7789',
  textInverse: '#FFFFFF',

  // 表面
  background: '#F6F8FB',
  surface: '#FFFFFF',
  surfaceAlt: '#F1F5F9',
  overlay: 'rgba(11, 31, 58, 0.48)',

  // 分隔 / 边框
  border: '#CBD5E1',
  borderStrong: '#94A3B8',
  borderControl: '#7C8AA0',
  divider: '#E2E8F0',

  // 语义色（fg 用于浅色底上的文字，soft 为底色）
  success: '#166534',
  successSoft: '#DCFCE7',
  warning: '#92400E',
  warningStrong: '#B45309',
  warningSoft: '#FEF3C7',
  danger: '#B91C1C',
  dangerPressed: '#991B1B',
  dangerSoft: '#FEE2E2',
  info: '#1D4ED8',
  infoSoft: '#DBEAFE',

  // 禁用 / 骨架屏
  disabledBg: '#E2E8F0',
  disabledText: '#64748B',
  skeleton: '#E2E8F0',
  skeletonHighlight: '#EEF2F7',
} as const;

export const courseColors = {
  slate: { background: '#E2E8F0', foreground: '#334155', solid: '#475569' },
  blue: { background: '#DBEAFE', foreground: '#1E40AF', solid: '#1D4ED8' },
  teal: { background: '#CCFBF1', foreground: '#115E59', solid: '#0F766E' },
  amber: { background: '#FEF3C7', foreground: '#92400E', solid: '#B45309' },
  rose: { background: '#FFE4E6', foreground: '#9F1239', solid: '#BE123C' },
  violet: { background: '#EDE9FE', foreground: '#5B21B6', solid: '#6D28D9' },
} as const;
export type CourseColorKey = keyof typeof courseColors;

export const chipTones = {
  neutral: { background: colors.surfaceAlt, foreground: colors.textSecondary },
  primary: { background: colors.primarySoft, foreground: colors.primary },
  success: { background: colors.successSoft, foreground: colors.success },
  warning: { background: colors.warningSoft, foreground: colors.warning },
  danger: { background: colors.dangerSoft, foreground: colors.danger },
  info: { background: colors.infoSoft, foreground: colors.info },
} as const;
export type ChipTone = keyof typeof chipTones;

/** 4pt 基准。键名为倍率：spacing[4] = 16。 */
export const spacing = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
} as const;

export const radii = {
  none: 0,
  xs: 6,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  full: 9999,
} as const;

export const typography = {
  fontFamily:
    Platform.select({ ios: 'System', android: 'sans-serif', default: 'System' }) ?? 'System',
  sizes: {
    display: 30,
    h1: 26,
    h2: 22,
    h3: 18,
    body: 16,
    label: 14,
    caption: 12,
  },
  lineHeights: {
    display: 38,
    h1: 32,
    h2: 28,
    h3: 24,
    body: 24,
    label: 20,
    caption: 16,
  },
  weights: {
    regular: '400',
    medium: '500',
    semibold: '600',
    bold: '700',
  },
} as const;

export const shadows = {
  none: {},
  sm: {
    shadowColor: colors.primary,
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  md: {
    shadowColor: colors.primary,
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
} as const;

export const layout = {
  screenPadding: 20,
  screenPaddingCompact: 16,
  minTouchTarget: 44,
  maxContentWidth: 560,
  cardGap: 12,
} as const;

export const motion = {
  fast: 120,
  normal: 200,
  slow: 320,
  skeletonPulse: 700,
  flipHalf: 120,
  flipReturn: 160,
} as const;

export const opacity = {
  pressed: 0.9,
  disabled: 0.5,
  skeletonMin: 0.55,
  skeletonMax: 1,
} as const;

export const zIndex = {
  base: 0,
  sticky: 10,
  overlay: 90,
  modal: 100,
  toast: 200,
} as const;

export const tokens = {
  colors,
  courseColors,
  chipTones,
  spacing,
  radii,
  typography,
  shadows,
  layout,
  motion,
  opacity,
  zIndex,
} as const;

export type AppTheme = typeof tokens;
