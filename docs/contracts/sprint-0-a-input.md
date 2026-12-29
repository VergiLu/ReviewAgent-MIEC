# 成员 A 侧接口契约确认单（0.1 历史输入）

> **状态：历史输入 —— 0.1 已冻结。**
> 最终契约以 [`docs/contracts/sprint-0-contract.md`](./sprint-0-contract.md) 与 [`shared/contracts/`](../../shared/contracts/) 为准；本文件保留为 A 在 0.1 冻结前提出的接口依赖与问题记录，不再作为实现依据。
>
> 范围：A 负责的屏幕 1 / 2 / 8、翻卡组件，以及 A 的 8 屏设计所依赖的字段与状态语义。
> 说明：以下 JSON 是当时的提案；若与冻结契约不一致，以冻结契约为准。

---

## 0. 冻结前 A 提出的 9 个问题（历史记录）

| # | 问题 | 影响的 A 侧交付 | A 的建议默认值 |
| :---: | :--- | :--- | :--- |
| 1 | `register` 是否直接返回 token？`displayName` 是否必填？ | 屏幕 1 注册成功后的去向 | 返回 token，注册后直接进 App；`displayName` 必填 |
| 2 | `examDate` 用 `YYYY-MM-DD` 还是 UTC 时间戳？`color` / `credits` 的枚举与范围？ | 屏幕 2 倒计时、颜色、排序 | `examDate: "2027-01-05"`（日期字符串，无时区）；`color` 取 6 个枚举值；`credits` 1–6 |
| 3 | `PATCH /me/settings` 改 `dailyHours` 后，服务端是否自动重排？ | 屏幕 8 保存后的提示、是否再调 `/plans/generate` | 服务端自动重排，并返回 `replanned` / `warnings` |
| 4 | 屏幕 5 周视图的 7 天数据从哪里来？ | A 的屏幕 5 设计、B 的实现 | 新增 `GET /plan/week?from=YYYY-MM-DD`，或 `GET /plan/today?range=week` |
| 5 | `GET /topics/:id/review` 是否隐藏 `answerIndex` / `explanation`？ | 屏幕 6 判分前不泄露答案 | 获取题目时不返回答案；提交后由 `/review/attempts` 返回 |
| 6 | `GET /me/progress` 无数据时返回 `null` 还是 0？ | 屏幕 8 空态 vs 0% 展示 | 无数据显示 `null`，A 展示「暂无」；`topicMastery` 空数组 |
| 7 | 屏幕 3 如何获取已上传资料及解析状态？失败重试、手动主题的接口是什么？ | 屏幕 3 / 4 设计 | 补 `GET /courses/:id/materials`、`GET /courses/:id`；重试 `POST /jobs/:id/retry`；手动主题 `POST /courses/:id/topics` |
| 8 | 改 `examDate` 后是否自动重排计划？ | 屏幕 2 编辑成功后的提示 | 若自动重排，响应带 `planChange`；若不自动，A 显示「考试日期已更新，建议重新生成计划」 |
| 9 | `logout` / `DELETE /me` 如何吊销 Token、清理本地缓存？ | 屏幕 8 退出与删号流程 | 服务端吊销 refresh；`apiClient` 清 SecureStore 与 Query 缓存 |

---

## 1. 通用约定（请确认）

- **Base URL**：`/api/v1`；A 不手动拼版本号，统一走 B 的 `apiClient`。
- **响应信封**：`{ data, error, meta }`。
  - 成功：`error: null`，`data` 为业务数据；
  - 失败：`error: { code, message, details? }`，A 对已知 `code` 使用自己的中文文案，未知错误回退 `error.message`，再兜底「操作失败，请稍后重试」。
- **错误码**：`VALIDATION_ERROR`、`UNAUTHORIZED`、`FORBIDDEN`、`NOT_FOUND`、`EMAIL_TAKEN`、`INVALID_CREDENTIALS`、`INVALID_FILE_TYPE`、`FILE_TOO_LARGE`、`RATE_LIMITED`、`LLM_UNAVAILABLE`、`NOT_FOUND_IN_MATERIALS`。
- **日期时间**：
  - `examDate` 建议使用日期字符串 `YYYY-MM-DD`，不带时区；A 用本地日历计算倒计时；
  - `createdAt` / `updatedAt` 等使用 ISO 8601 UTC，例：`2026-12-20T10:00:00.000Z`。
- **空值**：列表默认 `[]`；单值无数据用 `null`；错误时 `data` 尽量为 `null` 而不是 `{}`。
- **排序**：若 `GET /courses` 已按考试日期排序，请在契约中注明；A 仍会在客户端做一次稳定排序。
- **校验错误**：若能在 `error.details` 中返回字段级信息，A 会把错误落到对应输入框；否则只展示顶部 banner。

---

## 2. 屏幕 1：注册 / 登录

### 2.1 `POST /auth/register`

提案请求：

```json
{
  "email": "lin@example.com",
  "password": "abc12345",
  "displayName": "小林"
}
```

提案响应（若 register 直接发 token）：

```json
{
  "data": {
    "user": {
      "id": "usr_...",
      "email": "lin@example.com",
      "displayName": "小林"
    },
    "accessToken": "...",
    "refreshToken": "..."
  },
  "error": null,
  "meta": {}
}
```

需要确认：

- `displayName` 是否必填、长度上限是多少？
- 密码最小长度/复杂度规则是什么？A 的界面提示需要与服务端一致。
- 注册成功是否返回 token？若只返回 user，A 将切到登录页并预填邮箱。
- 是否返回 `409 EMAIL_TAKEN`、`400 VALIDATION_ERROR`？字段级错误结构是什么？

### 2.2 `POST /auth/login`

提案响应：

```json
{
  "data": {
    "user": {
      "id": "usr_...",
      "email": "lin@example.com",
      "displayName": "小林"
    },
    "accessToken": "...",
    "refreshToken": "..."
  },
  "error": null,
  "meta": {}
}
```

需要确认：

- `401 INVALID_CREDENTIALS` 与 `429 RATE_LIMITED` 的文案/是否带 `Retry-After`；
- 登录限流是按 IP + 账号还是仅账号；
- token 的存储与自动续期由 B 的 `apiClient` 负责，A 只调用 hooks（请提供 hook 名称与返回结构）。

### 2.3 `POST /auth/logout`

需要确认：

- 请求是否需要 `{ refreshToken }`，还是只需 `Authorization` 头？
- 响应是 `204` 还是 `{ data: null }`？
- 是吊销当前 refresh token，还是该用户全部会话？
- 前端清 `SecureStore` 与 Query 缓存由 B 的 hook 完成，还是 A 在成功回调里手动清？

---

## 3. 屏幕 2：课程列表

### 3.1 `GET /courses`

提案响应：

```json
{
  "data": [
    {
      "id": "crs_...",
      "name": "数据结构",
      "examDate": "2027-01-05",
      "credits": 3,
      "color": "blue",
      "createdAt": "2026-12-20T10:00:00.000Z"
    }
  ],
  "error": null,
  "meta": {}
}
```

需要确认：

- `color` 是否为枚举？A 的 Token 预留：`slate / blue / teal / amber / rose / violet`。若后端直接存 hex，A 需改为色值直出。
- `credits` 的范围、是否允许小数？
- `examDate` 的格式（见第 0 节问题 2）；
- 是否包含「已过考试日」的课程？A 的设计为：即将考试升序在前，已结束放末尾分组。

### 3.2 `POST /courses` / `PATCH /courses/:id` / `DELETE /courses/:id`

提案请求：

```json
{
  "name": "数据结构",
  "examDate": "2027-01-05",
  "credits": 3,
  "color": "blue"
}
```

需要确认：

- `POST` 返回 201 还是 200？响应是否返回完整 course？
- 课程名称长度上限、`credits` 是否允许小数（以共享 Zod 为准）；
- `PATCH` 是否支持部分字段？改 `examDate` 后是否自动重排计划（第 0 节问题 8）？
- `DELETE` 是否 204；是否级联删除 `Material / Chunk / Topic / PlanItem / Card / Attempt / ChatMessage` 等？请确认删除范围，A 的确认弹窗文案要与之一致。
- 删课后通知取消由 B 在 Sprint 5 接入；此前后端是否返回 `warnings`？

### 3.3 课程详情依赖（C 的页面，但 A 的 8 屏设计需要）

- 当前 API 表里没有 `GET /courses/:id`，也没有 `GET /courses/:id/materials`；屏幕 3 需要「已上传资料 + 解析状态」。建议补：
  - `GET /courses/:id`（或课程详情由 `GET /courses` + `GET /courses/:id/topics` 组合）；
  - `GET /courses/:id/materials`，返回 `{ id, fileName, pageCount, status, jobId, createdAt }`。
- 若 C 计划用 `GET /courses/:id/topics` 顺带返回 materials，也请在契约中写明。

---

## 4. 屏幕 8：我的 / 进度

### 4.1 `GET /me/progress`

提案响应：

```json
{
  "data": {
    "completionRate": 0.62,
    "quizAccuracy": 0.8,
    "dailyHours": 3,
    "topicMastery": [
      {
        "topicId": "top_...",
        "topicName": "机会成本",
        "courseId": "crs_...",
        "courseName": "经济学",
        "mastery": 0.72
      }
    ]
  },
  "error": null,
  "meta": {}
}
```

需要确认：

- 完成率/正确率是 0–1 还是 0–100？A 的页面按 0–1 设计，显示时转百分比。
- 无计划/无测验时是 `null` 还是 0？建议 `null`，A 显示「暂无」。
- 是否包含 `dailyHours`？若不在，A 需要另一个接口读取当前设置。
- `topicMastery` 是否包含所有课程的所有主题？是否按课程分组？A 的设计按课程分组展示。
- 是否需要 `completedTasks / totalTasks / quizAttempts` 计数？A 的统计卡可选显示。

### 4.2 `PATCH /me/settings`

提案请求：

```json
{
  "dailyHours": 4
}
```

提案响应（若服务端自动重排）：

```json
{
  "data": {
    "dailyHours": 4,
    "replanned": true,
    "planChange": {
      "generated": true,
      "warnings": []
    }
  },
  "error": null,
  "meta": {}
}
```

需要确认：

- `dailyHours` 的范围/步长：A 建议 0.5–12，步长 0.5；
- 是否自动重排（第 0 节问题 3）；
- 若重排失败，设置是否仍然保存？返回什么错误？
- 若当前没有计划，响应是否 `replanned: false`？
- A 的界面提示：保存后显示「已更新为 X 小时」+ 若重排则「未完成任务已重新安排，已完成记录保留」。

### 4.3 `DELETE /me` 与 `POST /auth/logout`

需要确认：

- `DELETE /me` 是否 204；级联范围是否包括课程、资料、主题、计划、卡片、测验、对话；
- 删号后旧 access/refresh token 是否立即失效；
- 删号成功后的客户端清理（SecureStore、Query 缓存、本地通知）由谁负责；
- A 的界面采用**两步确认**：第一步说明后果，第二步要求输入「删除」才可执行。服务端是否还需要密码或 `confirm` 字段？

---

## 5. 屏幕 5：周视图 / 计划数据（B 的实现，A 的设计依赖）

### 5.1 `GET /plan/today`

提案响应：

```json
{
  "data": {
    "date": "2027-01-02",
    "totalMinutes": 90,
    "completedMinutes": 30,
    "items": [
      {
        "id": "pi_...",
        "courseId": "crs_...",
        "courseName": "经济学",
        "courseColor": "blue",
        "topicId": "top_...",
        "topicName": "机会成本",
        "minutes": 60,
        "type": "LEARN",
        "status": "PENDING"
      }
    ]
  },
  "error": null,
  "meta": {}
}
```

需要确认：

- `type` 枚举：`LEARN` / `REVIEW` / `QUIZ`？A 的界面需要中文标签（学习 / 复习 / 测验）；
- `status` 枚举：`PENDING` / `COMPLETED` / `SKIPPED`？完成后是原地更新还是返回新列表？
- `PATCH /plan/items/:id` 的请求体是否为 `{ status }`？是否幂等？
- 「跳过」后该任务是否会自动顺延/重新安排？A 的确认文案要与此一致。
- `totalMinutes` / `completedMinutes` 是否由服务端计算？A 的进度条直接使用。

### 5.2 周视图

- 报告 §3.5 只有 `GET /plan/today`，但敏捷计划 3.2 要求周视图切换。请确认：
  - 方案 A：`GET /plan/today?range=week` 返回 7 天的 `days`；
  - 方案 B：新增 `GET /plan/week?from=YYYY-MM-DD`；
  - 方案 C：`GET /plan/today` 直接返回 `weekSummary` + `today`。
- A 的屏幕 5 设计会按「本周 7 天，今天高亮，显示每日总时长/任务数」来做；需要 7 天数据，不能只在前端用今天推测。

### 5.3 `POST /plans/generate`

- 请求体是否为空？还是 `{ courseIds?: string[] }`？
- 返回是否与报告附录 A 一致（`planId / days / totalMinutes / warnings`）？
- 生成失败/没有任何可排主题时返回什么错误码？
- 屏幕 3（C）与屏幕 5（B）都会触发它；请确认「已有计划时再次调用」的语义（重新生成/仅补充）。

### 5.4 通知权限被拒

- B 在屏幕 5 展示「通知未开启」提示条；请确认使用 `expo-notifications` 的权限状态字段名，以及「去设置」是否能通过 `Linking.openSettings()` 实现。

---

## 6. 屏幕 6：翻卡 + Quiz（A 的组件 + C 的接口）

### 6.1 `GET /topics/:id/review`

提案响应：

```json
{
  "data": {
    "topic": {
      "id": "top_...",
      "name": "机会成本",
      "courseId": "crs_...",
      "courseName": "经济学"
    },
    "cards": [
      {
        "id": "card_...",
        "front": "什么是机会成本？",
        "back": "为了得到某种东西而放弃的最大价值。",
        "sourcePage": 12
      }
    ],
    "quiz": [
      {
        "id": "q_...",
        "question": "机会成本的定义是？",
        "options": ["...", "...", "...", "..."],
        "sourcePage": 12
      }
    ]
  },
  "error": null,
  "meta": {}
}
```

需要确认：

- **获取题目时不要返回 `answerIndex` / `explanation`**，避免答案在客户端泄露；提交后由 `/review/attempts` 返回；
- `cards` 与 `quiz` 的排序是否稳定？`sourcePage` 是否 1-based？
- 每主题是否至少 5 张卡 + 3 题？如果不足，接口返回什么？
- 卡片/题目生成较慢时，是同步返回还是需要 Job 轮询？A 的屏幕 6 加载态按同步 200 先设计。

### 6.2 `POST /review/attempts`

提案请求：

```json
{
  "topicId": "top_...",
  "answers": [
    { "questionId": "q_...", "selectedIndex": 1 }
  ],
  "idempotencyKey": "uuid"
}
```

提案响应：

```json
{
  "data": {
    "attemptId": "att_...",
    "accuracy": 0.33,
    "correctCount": 1,
    "total": 3,
    "results": [
      {
        "questionId": "q_...",
        "selectedIndex": 1,
        "correctIndex": 0,
        "correct": false,
        "explanation": "...",
        "sourcePage": 12
      }
    ],
    "mastery": 0.4,
    "planChange": {
      "replanned": true,
      "summary": "已为你在 1 月 3 日增加 20 分钟复习",
      "addedMinutes": 20,
      "reviewDate": "2027-01-03"
    }
  },
  "error": null,
  "meta": {}
}
```

需要确认：

- 幂等键字段名与行为：同一个 key 重复提交是否返回同一次 `Attempt` 结果，而不是 409？
- `accuracy` 是否 `correctCount / total`（0–1）？
- `planChange` 是否需要 A 在屏幕 6 展示？B 的 `masteryService` 能返回哪些字段？
- **为支持中英双语，`planChange` 不要只返回一句中文 `summary`**：至少保留 `addedMinutes`、`reviewDate`、`replanned` 等结构化字段，由 A/C 用 `review.planChange*` 词典键本地化；若保留 `summary`，它只能作为兜底。
- 提交期间按钮禁用 + 服务端幂等是双保险；A 仍会按此设计。

### 6.3 翻卡组件 Props（A / C 共用）

A 已按如下接口实现（见 `app/src/components/Flashcard.tsx`）：

```ts
type FlashcardProps = {
  front: string;
  back: string;
  sourcePage: number;
  flipped?: boolean;
  initialFlipped?: boolean;
  onFlipChange?: (flipped: boolean) => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};
```

请 C 确认：

- `review` 返回的卡片字段能直接映射为 `front / back / sourcePage`；
- 多张卡片翻页由 C 管理（建议用 `key={card.id}` 重置正反面）；
- 来源页码显示为「来源 · 第 12 页」是否满足要求。

---

## 7. 其余屏幕的 A 设计依赖（由 C 实现，但请 C 确认）

| 屏幕 | 依赖接口 | A 需要知道的字段 |
| :---: | :--- | :--- |
| 3 课程详情 | `GET /courses/:id`、`GET /courses/:id/materials`、`GET /courses/:id/topics` | 课程 meta（名称/考试日期/学分/颜色）；资料 `{id,fileName,pageCount,status,jobId}`；主题 `{id,name,summary,importance,difficulty,minutes,sourcePage,mastery?}` |
| 4 上传资料 | `POST /courses/:id/materials`、`GET /jobs/:id`、重试接口、手动主题接口 | `materialId`、`status`、`jobId`；Job `{status,progress,error,pageCount}`；`progress` 是否 0–100；失败重试是 `POST /jobs/:id/retry` 还是重新上传；手动主题的路径/字段 |
| 7 答疑 | `POST /courses/:id/ask` | 成功：`answer`、`citations[{index,materialId?,materialName,page,snippet}]`、`confidence?`；资料外：HTTP 是否仍为 200、`data.answer` 是否为 `null`、`error.code` 是否为 `NOT_FOUND`（报告写的是 `NOT_FOUND_IN_MATERIALS`，两者需统一） |
| 6 复习 | `GET /topics/:id/review`、`POST /review/attempts` | 见第 6 节 |

---

## 8. 建议的共享类型合并方式

- 0.1 的 DoD 要求「三人共享的 API 类型/Zod Schema 已合并进主分支」。
- A 会直接 import `@/src/types/api`（或 B 指定的路径）里的 `Course`、`Progress`、`Review` 等类型，不在 A 的页面里重复声明。
- 请 B 在 0.1 给出最终类型文件路径和导出名；A 的 `theme/` 与 `components/` 不依赖这些类型（翻卡 Props 已独立）。

---

## 9. 非接口但需要在 0.1 确认的设计依赖

- **`ErrorBanner` 是否纳入公共组件库**：敏捷 0.4 的组件列表是 `Button/Input/Card/Chip/EmptyState/Skeleton`，A 的分工表和 8 屏失败重试都需要 `ErrorBanner`；A 已先实现。
- **日期选择器**：是否允许引入 `@react-native-community/datetimepicker`；若不引入，A 用 `YYYY-MM-DD` 文本输入 + 校验。
- **图标库**：是否使用项目已有图标库；A 不在截图/规范中新增第三方依赖。
- **字体放大/动态字体**：是否接受按钮 2 行、卡片自适应高度；A 按此设计。
- **中英双语**：B 在根布局包 `I18nProvider`；语言偏好是否持久化（建议用 B 的 store / SecureStore）、默认语言（A 默认 `zh`）；A 已提供 zh/en 词典与 `LanguageSwitch`。

---

## 10. 群消息版（可直接复制发给 B / C）

> （历史输入）Sprint 0 · 0.1 冻结前，A 侧提出的 9 个设计阻塞点：
>
> 1. `register` 是否返回 token、`displayName` 是否必填？
> 2. `examDate` 用 `YYYY-MM-DD` 还是 UTC 时间戳？`color` 是否枚举（slate/blue/teal/amber/rose/violet）？`credits` 范围？
> 3. `PATCH /me/settings` 改 `dailyHours` 是否自动重排？响应有没有 `replanned / warnings`？
> 4. 屏幕 5 周视图的 7 天数据接口是 `GET /plan/week` 还是 `GET /plan/today?range=week`？
> 5. `GET /topics/:id/review` 能否先不返回 `answerIndex/explanation`，提交后再给？
> 6. `GET /me/progress` 无数据是 `null` 还是 0？`topicMastery` 是否按课程分组？
> 7. 屏幕 3 的资料列表接口、Job 重试接口、手动输入主题接口分别是什么？目前 API 表里没有 `GET /courses/:id/materials`。
> 8. 修改课程 `examDate` 后是否自动重排计划？A 的编辑成功提示需要知道。
> 9. `logout` / `DELETE /me` 的级联范围、Token 吊销、本地缓存清理由谁做？
>
> 另外：`ErrorBanner` 是否纳入公共组件库？是否允许引入日期选择器 `@react-native-community/datetimepicker`？中英双语的 `I18nProvider` 由 B 在根布局包一层，语言偏好是否持久化？
>
> 详细 JSON 提案见 `docs/contracts/sprint-0-a-input.md`（历史输入；最终以 `sprint-0-contract.md` 为准）。
