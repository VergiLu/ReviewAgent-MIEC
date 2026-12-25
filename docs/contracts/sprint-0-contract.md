# Sprint 0 · Task 0.1 冻结设计契约（v1.0）

- **状态**：`FROZEN`（Sprint 0.1 完成交付物，Sprint 1–6 全员以此为唯一真相源）
- **适用仓库**：`VergiLu/ReviewAgent-MIEC`（Finals Week Review Planner）
- **对应机器可读产物**：
  - 数据库模型：`server/prisma/schema.prisma`
  - 共享 TypeScript 类型与 Zod 校验：`shared/contracts/`

---

## 1. 对原规划报告的 5 处设计缺口修正（ADR 冻结清单）

| 编号 | 原规划报告缺口 / 冲突 | 冻结修正方案 | 影响成员 |
| :---: | :--- | :--- | :---: |
| **FIX-1** | §3.5 排期接口写为单课路径 `POST /courses/:id/plan`，与跨课程错峰排期语义冲突，且缺少周视图查询端点 | 统一改为用户级跨课程排期 **`POST /api/v1/plans/generate`**；补齐周视图范围查询 **`GET /api/v1/plan?from=YYYY-MM-DD&to=YYYY-MM-DD`** | A / B |
| **FIX-2** | 表 3-4 缺少 `QuizQuestion` 表、`Topic.mastery`、`User.dailyHours`；`Attempt` 误挂在 `Card` 下且无幂等约束；`Material.pageCount` 同步返回且状态枚举不统一 | 在 `server/prisma/schema.prisma` 中新增 `QuizQuestion`、`QuizSubmission`（`@@unique([userId, idempotencyKey])` 防重规划）、`LlmCache`；`Attempt` 改挂 `QuizQuestion + QuizSubmission`；`Topic` 补 `mastery` 与 `sourceType`；`User` 补 `dailyHours` 与 `reminderTime`；`Material.pageCount` 改为可空，状态枚举统一为 `PENDING \| PROCESSING \| READY \| FAILED` | B / C |
| **FIX-3** | §3.5 缺少登出、删号、设置修改、手动主题兜底与失败任务重试端点 | 补齐 **`POST /api/v1/auth/logout`**、**`DELETE /api/v1/me`**、**`GET /api/v1/me`**、**`PATCH /api/v1/me/settings`**、**`POST /api/v1/courses/:id/topics`**（手动兜底）、**`POST /api/v1/jobs/:id/retry`**、**`GET /api/v1/health`** | A / B / C |
| **FIX-4** | 原报告同时出现“单日不超可用容量（100%）”与“顺延不超过 120% 容量”的口径模糊 | 明确两级容量上限：**常规排期严格 `<= 100%` 每日容量**（默认预留 20% 缓冲，临考紧急时可降缓冲但仍不超 100%）；**错过任务顺延次日上限 `<= 120%`**，超出时按优先级压缩/后移最低优先级 `LEARN` 任务，绝不修改 `DONE` 记录 | B |
| **FIX-5** | 原报告推荐 `pdf-parse`（默认合并全文且 0-based 页码易偏移），且未拆分 Chat LLM 与 Embedding 供应商（DeepSeek 无 Embedding 端点） | 统一使用 **`pdfjs-dist` 逐页提取 1-based 页码**；将 **`LLM_*`** 与 **`EMBEDDING_*`** 环境变量彻底拆分（如 DeepSeek Chat + Qwen DashScope `text-embedding-v3` 或 OpenAI `text-embedding-3-small`），并统一 `DEMO_MODE` 离线兜底 | C |

---

## 2. 通用 REST API 规范

- **Base URL**：`/api/v1`
- **鉴权**：除 `/health`、`/auth/register`、`/auth/login`、`/auth/refresh` 外，均需请求头 `Authorization: Bearer <accessToken>`。
  - Access Token：JWT，有效期 **15 分钟**。
  - Refresh Token：有效期 **7 天**，数据库仅存储 SHA-256 哈希；每次 `/auth/refresh` 执行轮换（旧 Token 标记 `revokedAt`），`/auth/logout` 撤销当前 Refresh Token，`/me` 删除账号时级联清空全部会话。
- **统一响应信封**：
  ```json
  {
    "data": {},
    "error": null,
    "meta": {
      "requestId": "req_...",
      "timestamp": "2026-12-25T15:00:00.000Z",
      "demoMode": false
    }
  }
  ```
- **日期与时间约定**：
  - **纯日历日期**（`examDate`、`PlanItem.date`、查询参数 `from`/`to`）：严格使用 `YYYY-MM-DD`（PostgreSQL `@db.Date`，按 UTC 日期校验非法日历如 `2026-13-40` → `400 VALIDATION_ERROR`）。
  - **时间戳**（`createdAt`、`updatedAt`、`expiresAt`、`completedAt`）：严格使用 ISO 8601 UTC（`YYYY-MM-DDTHH:mm:ss.sssZ`）。
- **密码策略（满足 FR-01 与集成测试 #2）**：
  - 长度 `8–128` 位，且**必须同时包含大写字母、小写字母与数字**（因此 `<8` 位以及纯小写+数字的弱密码如 `abc12345` 均返回 `400 VALIDATION_ERROR`）。
- **统一错误码枚举**（见 `shared/contracts/common.ts`）：

| `error.code` | HTTP 状态 | 说明 |
| :--- | :---: | :--- |
| `VALIDATION_ERROR` | 400 | Zod 参数校验失败、弱密码、非法日期、缺少 `examDate` |
| `INVALID_FILE_TYPE` | 400 | 上传文件非 `application/pdf` 或扩展名/魔数不符 |
| `SCANNED_PDF_UNSUPPORTED` | 422 / Job Error | PDF 可提取文本过少（疑似扫描件），引导使用手动主题兜底 |
| `UNAUTHORIZED` | 401 | 未携带 Token、Access Token 过期或签名无效 |
| `INVALID_CREDENTIALS` | 401 | 登录邮箱或密码错误 |
| `REFRESH_TOKEN_INVALID` | 401 | Refresh Token 已撤销、已轮换或过期 |
| `FORBIDDEN` | 403 | 越权访问他人课程/资料/任务/主题（IDOR 防护） |
| `NOT_FOUND` | 404 / 200* | 资源不存在（404）；**特例**：`POST /courses/:id/ask` 资料外问题返回 **HTTP 200**，且 `data.answer = null`、`error.code = "NOT_FOUND"` |
| `EMAIL_TAKEN` | 409 | 注册邮箱已存在 |
| `JOB_ALREADY_RUNNING` | 409 | 重复触发正在运行中的解析/生成任务 |
| `FILE_TOO_LARGE` | 413 | 上传 PDF 超过 20 MB（`20 * 1024 * 1024` 字节） |
| `RATE_LIMITED` | 429 | 触发登录限流或每用户 LLM/上传配额上限 |
| `LLM_UNAVAILABLE` | 503 | 上游 LLM/Embedding 服务不可用且未开启 `DEMO_MODE` |
| `INTERNAL_ERROR` | 500 | 未捕获服务端异常（日志脱敏，不泄露资料原文与堆栈） |

---

## 3. 全量冻结 REST API 契约

> 优先级标注：`P0` = Sprint 1–4 MVP 冻结必备；`P1` = Sprint 5 核心增强；`P2` = Backlog（不阻塞发布）。

### 3.1 系统与认证（成员 B 实现）

| 优先级 | 方法与路径 | 鉴权 | 请求要点 | 成功响应 `data` | 关键错误码 |
| :---: | :--- | :---: | :--- | :--- | :--- |
| P0 | `GET /api/v1/health` | 否 | 无 | `{ status: "ok", db: "up", demoMode }` | 503 |
| P0 | `POST /api/v1/auth/register` | 否 | `{ email, password, displayName }` | `201`: `{ user, accessToken, refreshToken }` | 400, 409 |
| P0 | `POST /api/v1/auth/login` | 否 | `{ email, password, deviceId? }` | `200`: `{ user, accessToken, refreshToken }` | 400, 401, 429 |
| P0 | `POST /api/v1/auth/refresh` | Refresh | `{ refreshToken }` | `200`: `{ accessToken, refreshToken }`（已轮换） | 400, 401 |
| P0 | `POST /api/v1/auth/logout` | 是 | `{ refreshToken }` | `200`: `{ revoked: true }` | 401 |

### 3.2 个人设置、进度与账号删除（成员 B 实现，成员 A 屏 8 消费）

| 优先级 | 方法与路径 | 鉴权 | 请求要点 | 成功响应 `data` | 关键错误码 |
| :---: | :--- | :---: | :--- | :--- | :--- |
| P0 | `GET /api/v1/me` | 是 | 无 | `{ id, email, displayName, dailyHours, reminderTime, createdAt }` | 401 |
| P0 | `PATCH /api/v1/me/settings` | 是 | `{ displayName?, dailyHours?, reminderTime? }`（`dailyHours` 0.5–16） | 更新后的 `user` 对象 | 400, 401 |
| P0 | `GET /api/v1/me/progress` | 是 | 无 | `{ planCompletionRate, quizAverageAccuracy, totalStudyMinutes, completedItems, totalItems, courseProgress[], topicMasteries[] }` | 401 |
| P0 | `DELETE /api/v1/me` | 是 | 可选 `{ confirm: true }` | `200`: `{ deleted: true }`（级联删除所有课程/资料/计划/测验与 RefreshToken） | 401 |

### 3.3 课程管理（成员 B 实现，成员 A 屏 2 / 成员 C 屏 3 消费）

| 优先级 | 方法与路径 | 鉴权 | 请求要点 | 成功响应 `data` | 关键错误码 |
| :---: | :--- | :---: | :--- | :--- | :--- |
| P0 | `GET /api/v1/courses` | 是 | 无（默认按 `examDate` 升序） | `{ courses: CourseSummary[] }`（含 `daysUntilExam`, `topicCount`, `materialCount`, `avgMastery`） | 401 |
| P0 | `POST /api/v1/courses` | 是 | `{ name, examDate, credits?, color? }`（`examDate` 必填 `YYYY-MM-DD`） | `201`: `CourseSummary` | 400, 401 |
| P0 | `GET /api/v1/courses/:id` | 是 | 路径 `:id`（校验 `requireOwner`） | `CourseDetail`（含 `materials[]`、`topics[]`、完成进度） | 401, 403, 404 |
| P0 | `PATCH /api/v1/courses/:id` | 是 | `{ name?, examDate?, credits?, color? }` | `200`: `CourseSummary` | 400, 401, 403, 404 |
| P0 | `DELETE /api/v1/courses/:id` | 是 | 路径 `:id`（校验 `requireOwner`） | `204 No Content`（级联删除资料/主题/计划/对话） | 401, 403, 404 |

### 3.4 资料上传、异步 Job 与主题管理（成员 C 实现）

| 优先级 | 方法与路径 | 鉴权 | 请求要点 | 成功响应 `data` | 关键错误码 |
| :---: | :--- | :---: | :--- | :--- | :--- |
| P0 | `GET /api/v1/courses/:id/materials` | 是 | 路径 `:id` | `{ materials: MaterialItem[] }` | 401, 403, 404 |
| P0 | `POST /api/v1/courses/:id/materials` | 是 | `multipart/form-data`，字段 `file`（仅 PDF，≤20 MB） | `201`: `{ materialId, jobId, status: "PENDING", pageCount: null }` | 400, 401, 403, 404, 413, 429 |
| P0 | `GET /api/v1/jobs/:id` | 是 | 路径 `:id`（仅本人任务） | `{ id, type, status, progress, stage, materialId, courseId, error, errorCode, updatedAt }` | 401, 403, 404 |
| P0 | `POST /api/v1/jobs/:id/retry` | 是 | 仅 `FAILED` 状态可重试 | `202`: `{ jobId, status: "PENDING" }` | 400, 401, 403, 404, 409 |
| P0 | `GET /api/v1/courses/:id/topics` | 是 | 路径 `:id` | `{ topics: TopicItem[] }`（含 `mastery`, `sourcePage`, `sourceType`） | 401, 403, 404 |
| P0 | `POST /api/v1/courses/:id/topics` | 是 | **手动主题兜底**：`{ name, summary?, importance, difficulty, minutes, sourcePage? }` | `201`: `TopicItem`（`sourceType: "MANUAL"`） | 400, 401, 403, 404 |
| P0 | `POST /api/v1/courses/:id/topics/regenerate` | 是 | 可选 `{ materialId? }` | `202`: `{ jobId, status: "PENDING" }` | 400, 401, 403, 404, 429 |

### 3.5 多课程错峰排期与今日计划（成员 B 实现）

| 优先级 | 方法与路径 | 鉴权 | 请求要点 | 成功响应 `data` | 关键错误码 |
| :---: | :--- | :---: | :--- | :--- | :--- |
| P0 | `POST /api/v1/plans/generate` | 是 | `{ startDate?, horizonDays?, courseIds?, bufferRatio?, preserveCompleted? }`（均可选，默认排全部未考课程、未来 7–14 天、读 `user.dailyHours`） | `200`: `{ generatedAt, dailyCapacityMinutes, totalMinutes, days: PlanDay[], warnings: string[] }` | 400, 401, 403 |
| P0 | `GET /api/v1/plan/today` | 是 | 可选 `?date=YYYY-MM-DD`（默认今天） | `200`: `{ date, dailyCapacityMinutes, scheduledMinutes, completedMinutes, completionRate, items: PlanItemDetail[] }` | 400, 401 |
| P0 | `GET /api/v1/plan` | 是 | 必填 `?from=YYYY-MM-DD&to=YYYY-MM-DD`（跨度 ≤ 31 天，供屏 5 周视图） | `200`: `{ from, to, dailyCapacityMinutes, days: PlanDay[] }` | 400, 401 |
| P0 | `PATCH /api/v1/plan/items/:id` | 是 | `{ status?, date? }`（`status`: `PENDING \| DONE \| SKIPPED`；`date` 改期为 P2 可选） | `200`: `PlanItemDetail` | 400, 401, 403, 404 |

### 3.6 复习卡片、Quiz 与动态重规划（成员 C 路由/判分 + 成员 B 重规划服务）

| 优先级 | 方法与路径 | 鉴权 | 请求要点 | 成功响应 `data` | 关键错误码 |
| :---: | :--- | :---: | :--- | :--- | :--- |
| P0 | `GET /api/v1/topics/:id/review` | 是 | 路径 `:id`（无缓存时按需生成并缓存，校验 `sourcePage`） | `200`: `{ topicId, topicName, mastery, cards: CardItem[] (>=5), questions: QuizQuestionClient[] (=3) }`（提交前不返回 `answerIndex`） | 401, 403, 404, 503 |
| P0 | `POST /api/v1/review/attempts` | 是 | `{ topicId, idempotencyKey, answers: [{ questionId, selectedIndex }] }` | `200`: `{ submissionId, idempotentReplay, topicId, correctCount, totalCount, accuracy, previousMastery, updatedMastery, results: [{ questionId, selectedIndex, answerIndex, correct, explanation, sourcePage }], replan: ReplanSummary }` | 400, 401, 403, 404 |

### 3.7 单轮 RAG 答疑与 P2 历年卷（成员 C 实现）

| 优先级 | 方法与路径 | 鉴权 | 请求要点 | 成功响应 `data` | 关键错误码 |
| :---: | :--- | :---: | :--- | :--- | :--- |
| **P1** | `POST /api/v1/courses/:id/ask` | 是 | `{ question }`（1–500 字符） | **命中**：HTTP 200 `{ data: { answer, citations: [{ index, materialId, page, snippet }], confidence, disclaimer }, error: null }`<br>**资料外 / 低于阈值**：HTTP 200 `{ data: { answer: null, citations: [], confidence, disclaimer }, error: { code: "NOT_FOUND", message: "你的课程资料中未找到足够依据回答该问题。" } }` | 400, 401, 403, 404, 429, 503 |
| **P2** | `POST /api/v1/courses/:id/past-papers` | 是 | `multipart/form-data`（`file`, `year`） | `202`: `{ paperId, jobId, status: "PENDING" }`（Backlog，不在界面暴露半成品入口） | 400, 401, 403, 413 |

---

## 4. 确定性排期算法、容量与动态重规划规范（FIX-4）

### 4.1 优先级与跨课程归一化
设当前排期基准日期为 $d_0$，课程 $c$ 的考试日期为 $E_c$，剩余天数 $\text{daysUntilExam}(c) = \max(1, E_c - d_0)$：
- 紧迫度：$\text{urgency}(c) = \frac{1}{\text{daysUntilExam}(c)}$
- 主题原始权重：$\text{rawPriority}(t) = t.\text{importance} \times t.\text{difficulty} \times \text{urgency}(c) \times (1 - 0.5 \cdot t.\text{mastery})$
- 课程内归一化：$\text{courseShare}(c) = \frac{c.\text{credits} \cdot \text{urgency}(c)}{\sum_{k \in \text{active}} k.\text{credits} \cdot \text{urgency}(k)}$，保证主题数量多的课程不会垄断全部每日预算；同一课程内按 $\text{rawPriority}(t)$ 降序、再按 `topic.id` 升序做确定性 tie-break。

### 4.2 六条约束与两级容量上限
设用户每日可用容量为 $C = \text{round}(\text{dailyHours} \times 60)$ 分钟，默认缓冲比例 $b = 0.20$：
1. **考试后不排（硬约束）**：对于任意计划项，严格满足 $\text{item.date} < E_c$。
2. **常规容量上限 `<= 100%`（硬约束）**：
   - 正常排期单日规划目标 $\le C \times (1 - b)$；
   - 当某课程临近考试（剩余天数不足以在 $80\%$ 容量内排完高优主题）时，允许压缩缓冲至最多 **$100\% \times C$** 并在 `warnings[]` 输出提示（如 `"Exam within 2 days; daily buffer reduced"`），**但常规排期绝不超过 $100\% \times C$**。
3. **错过任务顺延上限 `<= 120%`（硬约束）**：
   - 仅当存在历史未完成任务（`date < today` 且 `status = PENDING`）顺延至次日/当日时，允许单日上限放宽至 **$120\% \times C$**（即 $\text{floor}(1.2 \times C)$）；
   - 若顺延仍导致超载，**按 `priority` 从低到高依次压缩或后移普通 `LEARN` 项**，禁止无限堆叠，且不压缩已进入考前 3 天的 `REVIEW` 项。
4. **防饿死（14 天内考试课程）**：若 $1 \le E_c - d \le 14$ 且课程仍有未学/待复习主题，至少每 2 个可用日为该课程分配 1 个 slot（≥ 15 分钟）。
5. **错峰限额（7 天内双课竞争）**：若当日存在另一门处于 7 天内考试且仍有待学任务的课程，单一课程当日总时长不超过当日实际可用容量的 **50%**（若单课当天只剩唯一可排课程则豁免）。
6. **间隔复习与考前缓冲**：
   - 完成或安排 `LEARN` 后的主题在 **`+1` / `+3` / `+7` 天**（且严格 $< E_c$）自动插入 15–20 分钟 `REVIEW` 项；
   - 考前 1 天（$E_c - 1$）不排新 `LEARN` 主题，仅保留复习与缓冲。
7. **唯一性与已完成保护**：同一 `(courseId, topicId, date, type)` 至多 1 条记录；任何重新规划或修改 `dailyHours` 均**严格保留所有 `status = DONE` 的历史与当日记录**。

### 4.3 掌握度更新与 Quiz 动态重规划规则
- **掌握度更新公式**（`[0.0, 1.0]`）：
  - 首次作答该主题：`updatedMastery = accuracy`
  - 再次作答该主题：`updatedMastery = clamp(0.6 * accuracy + 0.4 * previousMastery, 0, 1)`
- **三档重规划动作**（仅作用于未来 2–3 天内、严格 `< examDate` 且 `status = PENDING` 的计划项）：
  1. **`accuracy < 0.60`**（例如 3 题错 2 题，33.3%）：
     - 在未来 2 天内（优先次日 `today + 1`，若为考试日或容量不可用则顺延至 `today + 2` 且 `< examDate`）为该主题新增或追加 **+20 分钟 `REVIEW`** 任务；
     - 同时在该日将优先级最低的下一个新主题（`LEARN`）时长等量减少 20 分钟（若减至 `< 15` 分钟则整体后移至下一可用日），保证该日不突破常规容量上限；若当日无 `LEARN` 可减，允许占用顺延缓冲（≤ 120%）。
  2. **`accuracy > 0.85`**（例如 3 题全对，100%）：
     - 降低后续复习频率：移除未来 3 天内该主题最近的一条冗余 `PENDING` `REVIEW` 项（若无未来 3 天内复习项，则将最近一条未来 `REVIEW` 时长减半且不低于 10 分钟）。
  3. **`0.60 <= accuracy <= 0.85`**：
     - 仅持久化更新后的 `Topic.mastery`，保持现有计划不变（`action: "KEEP"`）。
- **幂等保障**：`POST /api/v1/review/attempts` 必须携带客户端生成的 `idempotencyKey`（UUID）。同一 `(userId, idempotencyKey)` 重复请求时，**直接返回已持久化的 `QuizSubmission` 结果**（`idempotentReplay: true`），绝不重复写入 `Attempt` 或触发第二次重规划。

---

## 5. B ↔ C 内部服务契约与异步 Job 约定

全部 TypeScript 接口已固化在 `shared/contracts/services.ts`：

1. **核心闭环接口（C 调用 B）**：
   - `masteryService.recordAndReplan(input: RecordAndReplanInput): Promise<RecordAndReplanResult>`
   - C 在 `POST /api/v1/review/attempts` 中完成判分后，将答案判分结果、幂等键与 `accuracy` 交给 B（或由 B 提供事务回调），在同一数据库事务内写入 `QuizSubmission` / `Attempt`、更新 `Topic.mastery` 并调整未来 2–3 天 `PlanItem`。
2. **纯函数排期引擎（B 实现并单测）**：
   - `scheduler.generatePlan(input: SchedulerInput): SchedulerOutput`
   - `scheduler.replanForTopic(input: ReplanInput): ReplanOutput`
   - 纯函数、无数据库副作用、无 LLM 调用，直接接收 JSON 并输出可验证的 `PlanItem` 变更集。
3. **PDF / Chunk / 引用守门员（C 实现并单测）**：
   - `extractPages(buffer: Buffer): Promise<ExtractedPage[]>`（`page` 严格 1-based）
   - `chunkPages(pages: ExtractedPage[], materialId: string): PageChunk[]`（500–800 tokens，100 overlap，跳过空页）
   - `verifyCitations(answer: string, citations: Citation[], maxPageByMaterial: Record<string, number>): CitationCheckResult`
4. **进程内 Job Worker 约定（C 实现）**：
   - 状态迁移：`PENDING → PROCESSING → READY | FAILED`。
   - **重启自愈**：Express 启动时必须执行一次复位语句，将残留超过启动时间前的 `PROCESSING` 任务重置为 `PENDING`（若 `attempts >= 3` 则置为 `FAILED` 并记录 `WORKER_INTERRUPTED`），防止 Render/Railway 免费实例重启导致任务永久卡死。
   - **上传异步约定**：`POST /courses/:id/materials` 仅校验 PDF 类型/大小、持久化文件、写入 `Material(status=PENDING, pageCount=null)` 与 `Job(status=PENDING)` 后立即返回 `201`，绝不在 HTTP 请求内同步解析 PDF 或调用 LLM。

---

## 6. PDF 分页、LLM 与独立 Embedding 配置契约（FIX-5）

### 6.1 PDF 逐页提取策略
- 使用 **`pdfjs-dist`**（Node 侧 `pdfjs-dist/legacy/build/pdf.mjs`）逐页遍历 `pageNum = 1..pdf.numPages`，天然获得 **1-based 页码**，避免 `pdf-parse` 合并全文及 0-based 偏移问题。
- 单页清理后字符数 `< 20` 视为空页跳过；若整份 PDF 可提取总字符数 `< 100`（疑似纯图片扫描件），Job 标记 `FAILED` 且 `errorCode = "SCANNED_PDF_UNSUPPORTED"`，前端屏 4 引导用户切换“手动输入主题”兜底。

### 6.2 独立 LLM 与 Embedding 环境变量契约（供 Task 0.3 `.env.example` 直接复用）

| 变量名 | 用途 | 推荐值示例 |
| :--- | :--- | :--- |
| `DATABASE_URL` | Neon PostgreSQL 连接串 | `postgresql://...` |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | Access / Refresh JWT 签名密钥 | 独立 32+ 字节随机串 |
| `DEMO_MODE` | 离线演示兜底开关（`true` 时不调用外部 AI） | `false`（演示应急切 `true`） |
| `LLM_API_KEY` | 生成模型 Key（仅存后端） | DeepSeek / Qwen / OpenAI Key |
| `LLM_BASE_URL` | OpenAI-compatible Chat 接口根地址 | `https://api.deepseek.com/v1` |
| `LLM_MODEL` | 主题抽取 / 卡片 / Quiz / 答疑模型 | `deepseek-chat` / `qwen-plus` / `gpt-4o-mini` |
| `EMBEDDING_API_KEY` | **独立 Embedding Key**（未设时可回退 `LLM_API_KEY`） | Qwen DashScope / OpenAI Key |
| `EMBEDDING_BASE_URL` | **独立 Embedding 根地址**（解决 DeepSeek 无 Embedding 端点） | `https://dashscope.aliyuncs.com/compatible-mode/v1` 或 `https://api.openai.com/v1` |
| `EMBEDDING_MODEL` | 向量模型名 | `text-embedding-v3` / `text-embedding-3-small` |
| `EMBEDDING_DIMENSIONS` | 向量维度（写入与检索严格校验一致） | `1024`（Qwen）或 `1536`（OpenAI） |
| `RAG_SIMILARITY_THRESHOLD` | 余弦相似度拒答阈值（Sprint 6 20 题审核集校准） | `0.35` |

### 6.3 缓存与成本守门员
- 缓存键：`cacheKey = "${promptVersion}:${sha256(canonicalJson(input))}"`，落库 `LlmCache` 表。
- 限流：每用户每小时 ≤ 20 次 LLM 生成/答疑调用，每天 ≤ 5 次 PDF 上传。
- `DEMO_MODE=true`：直接从 `seed/fixtures.json` 返回预置主题、摘要卡、3 题 Quiz 与带页码引用的答疑结果（仍走真实的数据库持久化与确定性重规划算法，保证闭环真实可演）。
