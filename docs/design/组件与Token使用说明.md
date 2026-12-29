# 组件与 Token 使用说明

> Sprint 0 · 0.4 · 给成员 B / C 的接入说明
> 代码位于 `app/src/theme/` 与 `app/src/components/`；合并方式见根目录 `README.md`。

---

## 1. 导入方式

```ts
// Token
import { colors, spacing, radii, typography, layout, shadows } from '@/src/theme';

// 组件
import {
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorBanner,
  Flashcard,
  Input,
  LanguageSwitch,
  Skeleton,
} from '@/src/components';

// 中英双语
import {
  I18nProvider,
  useI18n,
  formatExamDate,
  formatCountdown,
  formatPercent,
} from '@/src/i18n';
```

- 页面里**不写裸色值/裸间距**，统一用 Token；确需一次性布局值时写在局部 `StyleSheet`。
- 组件不负责业务请求，B/C 页面传入数据和回调即可。
- 深色模式为 P2，本套 Token 仅 Light。

---

## 2. Token 速查

### 2.1 间距（4pt 基准）

| Token | 值 | 常用场景 |
| :--- | :---: | :--- |
| `spacing[1]` | 4 | 标签与文字、图标与文字 |
| `spacing[2]` | 8 | 按钮之间、字段与 helper |
| `spacing[3]` | 12 | 卡片间距、输入内边距 |
| `spacing[4]` | 16 | 卡片内边距、页面区块 |
| `spacing[5]` | 20 | 页面左右边距、大区块 |
| `spacing[6]` | 24 | 分区间距 |
| `spacing[8]` | 32 | 弹层/空态大留白 |

### 2.2 圆角与触控

- `radii.md` = 12：输入框、按钮；`radii.lg` = 16：卡片；`radii.xl` = 24：翻卡/弹层。
- `layout.minTouchTarget` = 44。组件已保证按钮/可点 Chip 的最小高度；页面自定义可点元素也需 ≥44×44。

### 2.3 文字

- 字体：系统默认（iOS `System` / Android `sans-serif`），中文回退正常。
- 页面标题用 `h1`（26/32），卡片标题 `h2`（22/28），正文 `body`（16/24），辅助信息 `caption`（12/16）。
- 正文不写死 `height`，只设 `minHeight`，避免系统字体放大截断。

### 2.4 对比度（已校验）

| 组合 | 对比度 |
| :--- | :---: |
| `text` / `surface` | 15.61 |
| `textSecondary` / `surface` | 7.58 |
| `textMuted` / `background` | 5.07 |
| `primary` / `primarySoft` | 9.86 |
| 白 / `primary` | 11.50 |
| 白 / `danger` | 6.47 |
| `success` / `successSoft` | 6.49 |
| `warning` / `warningSoft` | 6.37 |
| `danger` / `dangerSoft` | 5.30 |
| `borderControl` / `surface` | 3.50 |
| `focus` / `surface` | 5.17 |

> 颜色不是唯一线索：状态组件同时输出文字（如「已完成」「还有 3 天」「待加强」）。
> 深色模式、动态字体极端放大、VoiceOver 全流程还需在 S5 的 5.4 做真机收口。

---

## 3. Button

```tsx
<Button label="登录" loading={isSubmitting} fullWidth onPress={handleSubmit(onSubmit)} />
<Button label="取消" variant="secondary" onPress={close} />
<Button label="删除课程" variant="danger" loading={deleting} onPress={confirmDelete} />
<Button label="重试" size="sm" variant="secondary" onPress={refetch} />
```

| Prop | 类型 | 默认 | 说明 |
| :--- | :--- | :--- | :--- |
| `label` | `string` | — | 必填；默认无障碍标签 |
| `variant` | `'primary' \| 'secondary' \| 'ghost' \| 'danger'` | `primary` | 主/次/文字/危险 |
| `size` | `'sm' \| 'md' \| 'lg'` | `md` | 最小高度 44/48/52 |
| `loading` | `boolean` | `false` | 自动禁用 + spinner + `accessibilityState.busy` |
| `disabled` | `boolean` | — | 禁用态 + 无障碍状态 |
| `fullWidth` | `boolean` | `false` | 撑满容器 |
| `leftIcon` | `ReactNode` | — | 左侧图标（不新增图标库依赖） |
| `style` / `labelStyle` | StyleProp | — | 局部覆盖 |

- 主按钮文字用白字，对比度 11.5:1；次按钮边框用 `borderControl`（3.5:1）。
- 禁用态颜色为中性灰，仍有 `disabled` 语义；不要只把按钮变淡而不禁用。

---

## 4. Input（配合 React Hook Form + Zod）

```tsx
import { Controller, useForm } from 'react-hook-form';

const { control, handleSubmit, formState } = useForm<LoginForm>({ ... });

<Controller
  control={control}
  name="email"
  render={({ field, fieldState }) => (
    <Input
      label="邮箱"
      required
      value={field.value}
      onChangeText={field.onChange}
      onBlur={field.onBlur}
      error={fieldState.error?.message}
      keyboardType="email-address"
      autoCapitalize="none"
      autoComplete="email"
      textContentType="emailAddress"
      placeholder="name@example.com"
    />
  )}
/>
```

| Prop | 类型 | 说明 |
| :--- | :--- | :--- |
| `label` | `string` | 必填，常显标签 |
| `error` | `string \| null` | 字段错误；展示为「！{error}」并加红边 |
| `helperText` | `string` | 帮助文字（无错误时显示） |
| `required` | `boolean` | 显示 `*`；默认无障碍标签加「，必填」 |
| `leftAccessory` / `rightAccessory` | `ReactNode` | 例如密码显示/隐藏按钮 |
| `containerStyle` / `inputStyle` | StyleProp | 局部布局 |
| 其余 | `TextInputProps` | 直接透传 |

- 内部用 `forwardRef<TextInput>`，可给 RHF 的 `Controller` 或 `register` 用。
- 错误/帮助文字在输入框下方，`accessibilityHint` 同步；错误文字用 alert + live region。
- 输入框最小高度 48；聚焦/错误时边框变 2px（左右 padding 自动补偿，避免文字位移）。
- 密码切换按钮建议 `size=44` 的可点区域，label 用「显示密码 / 隐藏密码」。

---

## 5. Card

```tsx
<Card>
  <Text>课程名</Text>
</Card>

<Card onPress={() => router.push(`/course/${course.id}`)} accessibilityLabel="查看课程详情">
  ...
</Card>
```

- `variant`：`default`（白底轻阴影）/ `outlined`（加强边框）/ `subtle`（浅灰底）。
- `padding` 默认 16。
- **避免嵌套**：如果卡片内还要放「更多」按钮，外层用非可点 `Card`，内部主内容区与「更多」分别做 Pressable。
- 有 `onPress` 时自动使用 `accessibilityRole="button"`；无 `onPress` 时按普通容器。

---

## 6. Chip

```tsx
<Chip label="还有 3 天" tone="danger" />
<Chip label="来源 · 第 12 页" tone="primary" />
<Chip label="今日" variant="filter" selected={view === 'today'} onPress={() => setView('today')} />
```

| Prop | 类型 | 说明 |
| :--- | :--- | :--- |
| `label` | `string` | 必填 |
| `variant` | `'status' \| 'filter'` | 状态展示 / 可选筛选 |
| `tone` | `'neutral' \| 'primary' \| 'success' \| 'warning' \| 'danger' \| 'info'` | status 使用 |
| `selected` | `boolean` | filter 使用；带 `accessibilityState.selected` |
| `onPress` | `() => void` | 有则变成按钮，最小 44×44 |
| `disabled` / `icon` / `style` | — | — |

- 状态芯片必须带文字，不要只靠颜色；`status` 不可点，`filter` 可点。
- 筛选 chip 的选中态同时有底色变化与 `selected` 语义。

---

## 7. EmptyState

```tsx
<EmptyState
  title="还没有课程"
  description="添加第一门考试，系统会据此安排你的复习节奏。"
  actionLabel="新建课程"
  onAction={openCreate}
/>
```

| Prop | 说明 |
| :--- | :--- |
| `title` / `description` | 标题必填；说明建议包含「为什么为空 + 下一步」 |
| `actionLabel` / `onAction` | 主 CTA |
| `secondaryActionLabel` / `onSecondaryAction` | 次 CTA |
| `icon` | 可选；不传使用内置文档占位图 |
| `style` / `testID` | — |

- 标题为 header，插图对读屏隐藏。
- 空态必须给 CTA（除非该页确实没有可执行动作）。

---

## 8. ErrorBanner

```tsx
<ErrorBanner
  title="课程加载失败"
  message="无法连接服务器，请检查网络后重试。"
  onRetry={refetch}
/>
<ErrorBanner tone="info" title="已更新" message="已更新为 4 小时，未完成任务已重新排期。" />
```

| Prop | 说明 |
| :--- | :--- |
| `message` | 必填错误/提示正文 |
| `title` | 不传时按 tone 用「出错了/注意/提示」 |
| `tone` | `'error' \| 'warning' \| 'info'` |
| `onRetry` / `retryLabel` | 有则展示「重试」按钮 |
| `style` / `testID` | — |

- 图标 + 标题 + 正文，状态不只依赖底色；正文为 alert + live region。
- `tone="info"` 也可用于成功后的非阻断提示；不要用它替代弹层确认。
- 0.1 契约确认前，`ErrorBanner` 是 A 的分工表额外列出的组件；若团队决定不纳入公共库，可把错误态统一改成 `EmptyState` + 重试，但**不能没有重试入口**。

---

## 9. Skeleton

```tsx
<Skeleton height={20} width="60%" />
<Skeleton height={84} radius={radii.lg} />
```

| Prop | 默认 | 说明 |
| :--- | :--- | :--- |
| `width` | `'100%'` | 数字/百分比/`auto` |
| `height` | 16 | 高度 |
| `radius` | `radii.sm` | 圆角 |
| `tone` | `'default'` | `subtle` 更浅 |
| `style` / `testID` | — | — |

- 对读屏隐藏；开启「减少动态效果」时停止脉冲。
- 整屏加载按真实布局拼（标题/卡片/列表），避免内容跳动。

---

## 10. Flashcard（给 C 接屏幕 6）

```tsx
<Flashcard
  key={card.id}          // 换卡时重置为正面
  front={card.front}
  back={card.back}
  sourcePage={card.sourcePage}
/>
```

```tsx
// 需要受控时
const [flipped, setFlipped] = useState(false);
<Flashcard
  front={card.front}
  back={card.back}
  sourcePage={card.sourcePage}
  flipped={flipped}
  onFlipChange={setFlipped}
/>
```

| Prop | 说明 |
| :--- | :--- |
| `front` / `back` | 正面问题/概念，背面要点 |
| `sourcePage` | 1-based 页码；背面显示「来源 · 第 N 页」 |
| `flipped` | 受控状态；不传则组件内部管理 |
| `initialFlipped` | 非受控初始状态（默认 false） |
| `onFlipChange` | 翻转目标变化时回调 |
| `disabled` / `style` / `testID` | — |

- 纯展示，无网络；由 C 传入 review 接口数据。
- 整个卡片是可访问按钮，读屏会读当前面内容 + 来源页码 + 操作提示。
- 翻转在 90° 处切换内容；reduceMotion 下直接切换，无动画。
- 多张卡片翻页由 C 管理（`上一张/下一张` 按钮），换卡时用 `key` 重置。
- 背面内容由 C 保证是简短要点；极长文本会让卡片变高，这是预期行为。

---

## 11. 中英双语（i18n）与 LanguageSwitch

### 11.1 Provider 接入（B 的根布局）

```tsx
import { I18nProvider } from '@/src/i18n';

<I18nProvider
  initialLocale={storedLocale ?? 'zh'}   // 可选；不传默认 zh
  onLocaleChange={(next) => saveLocale(next)} // 可选；接到 B 的 store / SecureStore
>
  <App />
</I18nProvider>
```

- 根布局包一层后，所有 `useI18n()` 与 `LanguageSwitch` 才会生效。
- 未包 Provider 时组件仍可用，但固定中文，切换按钮不会生效。
- A 不写 B 的存储层：跨重启持久化由 B 决定；`onLocaleChange` 只负责通知。

### 11.2 页面里怎么用

```tsx
const { t, locale, setLocale } = useI18n();

<Text>{t('courses.title')}</Text>
<Text>{t('courses.countdownDays', { days: 3 })}</Text>
<Button label={t('courses.newCourse')} onPress={openCreate} />
<LanguageSwitch />
```

```tsx
const days = daysUntilExam(course.examDate);
<Chip label={formatCountdown(days, locale)} tone={days <= 3 ? 'danger' : 'neutral'} />
<Text>{formatExamDate(course.examDate, locale)}</Text>
<Text>{formatPercent(progress.planCompletionRate, locale)}</Text>
```

- 所有文案从 `app/src/i18n/zh.ts` / `en.ts` 取；两套键集已校验一致（327 个）。
- 日期/倒计时/百分比用 `format.ts`，不手工拼月份和「天」。
- 倒计时统一用 `countdownToday / countdownTomorrow / countdownDays / countdownEnded` 四个键，避免英文单复数。
- `errors.*` 是错误码的兜底映射；已知 `code` 时页面用对应键，未知才显示服务端 `error.message`。

### 11.3 组件内置文案

- `Input` 的「必填」、`ErrorBanner` 的默认标题/「重试」、`Flashcard` 的「概念卡/要点/来源/翻面提示」已改用 `useI18n()`；
- 不需要每个页面重复传这些标签；
- 如果确实需要覆盖，仍可传 `Input.accessibilityLabel`、`ErrorBanner.title/retryLabel` 等 Props。

### 11.4 LanguageSwitch

```tsx
<LanguageSwitch />
```

- 两个 filter chip：`中文` / `EN`；最小 44×44；`accessibilityRole="radiogroup"` + `selected` 语义；
- 放在屏幕 1 头部右上角（未登录也能切）和屏幕 8 头部右上角；
- 切换后依赖 `t()` 的所有页面立即重渲染。

### 11.5 必须遵守

- 页面不写死中文/英文；包括 `accessibilityLabel`、弹层标题、Toast/空态/错误文案。
- 英文长度通常比中文长 20–40%：按钮允许 2 行、卡片高度自适应、不写死宽度；在 320pt 与放大字体下检查截断。
- `replan` 不要只返回一句中文 `reason`；结构化返回 `action` / `deltaMinutes` / `changedItems`，由页面用 `review.planChangeAdded / Kept / Less` 等键本地化（见 `shared/contracts/review.ts`）。
- 装饰性 kicker（`STUDY PLAN` / `TODAY` / `MY PROGRESS`）在两种语言下保留英文品牌风格；功能性文案必须翻译。

---

## 12. 页面级错误/空态组合建议

- 列表加载失败但有旧数据：顶部 `ErrorBanner` + 保留列表。
- 首次加载失败：内容区 `ErrorBanner`，不要空白。
- 空列表：`EmptyState` + CTA；如果 CTA 需要权限/前置条件，用 helper 说明。
- 表单保存失败：字段级 `Input.error` + 顶部 `ErrorBanner`（网络错误）。
- 进度条：自定义 View + `accessibilityRole="progressbar"`，同时显示百分比文字；A 的屏幕 8 会按此实现。

---

## 13. 提交前自查

- [ ] 没有硬编码颜色/字号（全走 Token）。
- [ ] 可点元素 ≥44×44；有 label/role/state。
- [ ] 状态不只靠颜色。
- [ ] 加载、空、错误、成功四态齐全。
- [ ] 按钮 loading 时禁用，防重复提交。
- [ ] 键盘/读屏能完成主流程。
- [ ] 页面/弹层/无障碍文案全部走 `t()`，没有写死的中文/英文。
- [ ] 日期、倒计时、百分比使用 `format.ts`；英文单复数与 320pt 截断已检查。
- [ ] 根布局已包 `I18nProvider`；屏幕 1 / 8 的 `LanguageSwitch` 生效。
- [ ] 未引入新的第三方依赖（日期选择器/图标库需团队先确认）。
