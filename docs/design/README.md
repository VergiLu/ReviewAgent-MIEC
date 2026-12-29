# Sprint 0.4 · UI/UX、设计系统与中英双语

> 成员 A 的 Sprint 0 交付说明。
> 对应《敏捷开发推进计划》Sprint 0：**0.1 接口契约参与（最终以冻结契约为准）+ 0.4 8 屏线框规范、Design Token、公共组件骨架、中英双语**。

## 1. 契约状态

- Sprint 0.1 已于仓库中冻结：见 [`docs/contracts/sprint-0-contract.md`](../contracts/sprint-0-contract.md) 与 [`shared/contracts/`](../../shared/contracts/)。
- A 在 0.1 冻结前的接口问题与提案保留在 [`docs/contracts/sprint-0-a-input.md`](../contracts/sprint-0-a-input.md)，仅作历史记录；实现以冻结契约和共享 Zod 类型为准。
- 本目录的设计规范中，凡标注「0.1 问题」的条目均为历史输入；最终字段、范围和语义以冻结契约为准。

## 2. 交付内容

### 2.1 代码（已放入 `app/src/`）

- [`app/src/theme/`](../../app/src/theme/)
  - `tokens.ts`：颜色、文字、语义色、课程色、间距、圆角、字号、阴影、布局、动效；
  - 对比度：正文/标签 ≥4.5:1，控件边界 ≥3:1。
- [`app/src/components/`](../../app/src/components/)
  - `Button`、`Input`、`Card`、`Chip`、`EmptyState`、`ErrorBanner`、`Skeleton`、`Flashcard`、`LanguageSwitch`、`useReducedMotion`；
  - 所有组件为 React Native 实现，无新增第三方依赖。
- [`app/src/i18n/`](../../app/src/i18n/)
  - `zh.ts` / `en.ts`：各 327 个键，键集一致；
  - `translate.ts`、`I18nProvider.tsx`、`format.ts`（日期/倒计时/百分比）；
  - `formatExamDate` / `formatCountdown` / `formatPercent` 已用 `Intl` 处理中英差异。

> 仓库当前还没有 B 的 `app/` 包（0.2）；A 只提交了 `app/src` 下的文件，B 初始化 Expo Router 骨架后即可直接使用。

### 2.2 设计文档

- [`8屏线框规范.md`](./8屏线框规范.md)：8 屏布局、三态、文案、交互、无障碍、中英双语规则；
- [`组件与Token使用说明.md`](./组件与Token使用说明.md)：Token 速查、组件 Props、RHF + Zod 接入、i18n 接入；
- [`design-system.html`](./design-system.html)：Token/组件视觉预览；
- [`wireframes.html`](./wireframes.html)：中文 8 屏主状态线框图；
- [`wireframes_en.html`](./wireframes_en.html)：英文 8 屏主状态线框图；
- [`exports/wireframes-board.png`](./exports/wireframes-board.png) / [`exports/wireframes-board-en.png`](./exports/wireframes-board-en.png)：中/英文线框图 PNG；
- [`exports/design-system.png`](./exports/design-system.png)：设计系统预览 PNG。

## 3. 接入方式

### 3.1 根布局包 `I18nProvider`

B 在 `app/app/_layout.tsx` 顶层包一层：

```tsx
import { I18nProvider } from '@/src/i18n';

<I18nProvider initialLocale="zh" onLocaleChange={(locale) => saveLocale(locale)}>
  {children}
</I18nProvider>
```

- 不包 Provider 时组件仍可用，但固定中文、`LanguageSwitch` 不生效；
- 语言偏好持久化由 B 决定：把 `onLocaleChange` 接到 store / SecureStore，启动时读取 `initialLocale`；
- 默认语言为 `zh`；如需跟随系统语言，B 把系统 locale 传给 `initialLocale`（A 不新增 `expo-localization` 依赖）。

### 3.2 语言切换入口

- 屏幕 1 登录页头部右上角：未登录也可切换；
- 屏幕 8「我的」头部右上角：登录后切换；
- `LanguageSwitch` 使用 `Chip` 的 filter 形态，中文 / EN，最小 44×44，选中态有 `selected` 无障碍语义。

### 3.3 页面文案规则

- 页面、弹层、空态、错误、无障碍 label 一律用 `useI18n().t(...)`，不写死中文或英文；
- 日期/倒计时/百分比用 `format.ts`；
- 倒计时用 `countdownToday / countdownTomorrow / countdownDays / countdownEnded`，避免英文单复数；
- `replan` 使用 `action / deltaMinutes / changedItems` 等结构化字段；UI 文案用 `review.planChange*` 键本地化，`reason` 仅作兜底；
- 英文文案通常比中文长 20–40%：按钮允许 2 行、卡片高度自适应、不要写死宽度。

## 4. 组件说明与待确认

- `ErrorBanner` 是 A 根据失败重试态补充的组件；敏捷 0.4 的六组件列表未包含，已按 A 的分工表实现。
- `LanguageSwitch` 是本次中英双语需求新增的组件。
- `ErrorBanner` 默认标题/重试、`Input` 的「必填」、`Flashcard` 的「概念卡/要点/来源」已接入 i18n；无需每个页面重复传这些标签。
- 仍待团队确认的非功能性事项：是否引入 `@react-native-community/datetimepicker`、是否使用项目已有图标库。
- 当前仓库没有 `app/` 包和 `react-native` 类型，**尚未在真实 Expo 工程执行 `tsc --noEmit` / ESLint / 真机预览**；合并到 B 的 app 骨架后需要补跑。
- 语言偏好持久化尚未接入；A 只提供 `onLocaleChange` 回调。

## 5. 契约对齐记录

- 已在 0.1 冻结后校对：`/me/progress` 字段、`/me/settings` 的 `dailyHours` 0.5–16、课程 `color` 为 hex、`credits` 0.5–30、显示名 80、课程名 120、周视图 `GET /plan?from&to`、计划状态 `PENDING|DONE|SKIPPED`、复习 `questions`/`replan`、答疑 `NOT_FOUND`/citation 字段；
- 设计文档中仍保留 A 在冻结前提出的问题，作为决策记录；如与冻结契约不一致，以 [`sprint-0-contract.md`](../contracts/sprint-0-contract.md) 与 [`shared/contracts/`](../../shared/contracts/) 为准。

## 6. 验收 / 后续

- Sprint 0.4 的 A 侧交付：8 屏规范、Token、公共组件、i18n 与中英线框图均已落地；
- Sprint 1 起：A 用本套 Token/组件/i18n 实现屏幕 1（登录/注册）与屏幕 2（课程列表 + 弹窗）；
- 每个 PR 检查 B/C 页面是否使用 Token、公共组件与 i18n 词典，不在页面里写死文案。
