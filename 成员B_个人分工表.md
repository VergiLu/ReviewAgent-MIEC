# CS385FZ 期末复习规划助手 — 成员 B 个人分工表

- **项目名称**：Finals Week Review Planner（期末复习规划助手）
- **角色定位**：主力开发 1 — 全栈底座 + 核心多课程排期算法与动态重规划闭环 + 计划页/本地通知
- **工作量占比**：约 **38%**
- **核心目标**：搭建前后端工程底座与数据模型，交付项目最核心的技术与原创性亮点——**确定性多课程错峰排期 + 测验驱动动态重规划**，并打通「计划/今日页 + 本地通知」与完整安全鉴权体系。

---

## 一、负责模块与目录归属

### 1. 前端底座与业务屏幕（1 屏 + 公共工程层 + 设备能力）

| 模块 / 屏幕 | 归属路径 | 核心职责与验收要点 |
| :--- | :--- | :--- |
| **前端工程底座** | `app/app/_layout.tsx`<br>`app/src/api/`<br>`app/src/hooks/`<br>`app/src/store/` | 搭建 Expo Router `(auth)` 与 `(tabs)` 路由栈；配置 TanStack Query + Zustand（仅存 UI 状态）；封装统一 `apiClient`（基于 `expo-secure-store` 存取 Token、401 自动触发 Refresh 轮换与登出兜底） |
| **屏幕 5：计划 / 今日** | `app/app/(tabs)/plan.tsx` | 默认展示今日任务列表、预计总时长与完成进度；支持切换周视图；支持完成/跳过任务与手动触发重排；覆盖加载/空状态/错误重试三态 |
| **本地通知调度** | `app/src/lib/notifications.ts` | 基于 `expo-notifications` 实现每日复习提醒 + 考试前 7/3/1 天上午 9:00 DDL 提醒；计划生成/修改/课程删除后自动取消并重排通知；权限被拒时不阻塞主流程并展示提示 |

### 2. 后端底座、数据模型与核心算法（`server/`）

- **单仓与分层骨架**：初始化 `app/` + `server/` 目录，落地 Express + TypeScript 三层架构（`routes → services → repositories`）、统一错误响应 `{ data, error, meta }`、`zod` 校验中间件、`helmet`、CORS 白名单、限流（`express-rate-limit`）及脱敏日志。
- **Prisma Schema 与迁移（`server/prisma/schema.prisma`）**：
  - 完整定义全部数据表与级联删除约束，**并重点补齐原规划报告中的 3 处缺口**：
    1. 新增 `QuizQuestion` 表（`id, topicId, question, options, answerIndex, explanation, sourcePage`）
    2. `Topic` 表补充 `mastery`（0–1 浮点）字段
    3. `User` 表补充 `dailyHours`（默认 3.0）字段
- **认证与课程服务（`auth`、`courses`、`me`）**：
  - `POST /api/v1/auth/register`、`POST /api/v1/auth/login`、`POST /api/v1/auth/refresh`、**`POST /api/v1/auth/logout`**（补齐）、**`DELETE /api/v1/me`**（FR-17 级联删号）
  - `GET/POST /api/v1/courses`、`PATCH/DELETE /api/v1/courses/:id`、`GET /api/v1/me/progress`、`PATCH /api/v1/me/settings`
  - 实现 `bcrypt` 密码哈希、JWT（Access 15m / Refresh 7d 轮换存哈希）与 `requireOwner` 防 IDOR 越权中间件。
- **核心排期算法与动态重规划（`server/src/services/scheduler.ts`、`mastery.ts`）**：
  - **跨课程排期接口**：修正原报告单课路径，统一实现 **`POST /api/v1/plans/generate`**（用户级跨课程统一排期）、`GET /api/v1/plan/today`、`PATCH /api/v1/plan/items/:id`。
  - **确定性纯函数排期规则**（输入输出纯 JSON，完全与 LLM 解耦）：
    - 优先级：`urgency = 1 / max(1, daysUntilExam)`，`priority = importance × difficulty × urgency`（按课归一化防单课垄断）
    - 硬约束：考试后不排；14 天内考试的课程至少每 2 天 1 个 slot；另一门课 7 天内考试时单课 ≤ 当日 50%；学过主题在 `+1 / +3 / +7` 天插入复习；考前 1 天留缓冲不排新主题
    - **统一容量优先级**：常规排期严格 ≤ 100% 每日可用时长；错过任务顺延次日时上限允许 120%，超出则按优先级压缩低优任务，避免无限堆叠
  - **掌握度更新与动态重规划**：对外提供 `masteryService.recordAndReplan(userId, topicId, accuracy, idempotencyKey)`：
    - 正确率 `<60%`：2 天内增加 20 分钟复习，并等量压缩下一个新主题时长
    - 正确率 `>85%`：降低后续复习频率；中间区间保持原计划
    - 事务内更新掌握度与未来 2–3 天 `PlanItem`，严格保留已完成记录，并通过幂等键防止重复提交触发两次重规划。

---

## 二、协作边界与防冲突纪律

- **与成员 A 的交界**：
  - 第 1 周第 2 天提供登录/注册与课程 CRUD 的前端 TanStack Query hooks，让 A 可以并行联调屏幕 1/2/8。
  - 屏幕 5（计划/今日页）统一使用 A 提供的 Design Token 与基础组件。
- **与成员 C 的交界**：
  - 第 1 周第 2 天与 C 共同冻结 `schema.prisma` 与 TypeScript API 契约（避免后续改表冲突）。
  - **核心闭环契约**：C 完成 Quiz 判分并写入 `Attempt` 后，在服务端直接调用 B 的 `masteryService.recordAndReplan(...)` 返回更新后的掌握度与变动摘要，确保“错两题 → 次日多 20 分钟”无缝打通。
- **代码目录归属**：维护 `server/prisma/`、`server/src/middleware/`、`server/src/routes/{auth,courses,plan,me}.ts`、`server/src/services/{auth,course,scheduler,mastery}.ts`、`app/src/{api,hooks,store,lib/notifications.ts}` 与屏幕 5。

---

## 三、六周个人执行清单

### 第 1 周：骨架搭建 + 契约冻结 + 认证与建课打通
- [ ] 初始化单仓工程（`app/` Expo Router + `server/` Express/TS），配置 ESLint/Prettier 与 `strict` 模式。
- [ ] 与 C 共同冻结修正后的 `schema.prisma` 与 API 契约，完成首批数据库迁移。
- [ ] 完成 Auth（注册/登录/Refresh 轮换/登出/删号）与 Course CRUD 接口 + `requireOwner` 中间件。
- [ ] 完成前端 `apiClient` + `SecureStore` 拦截器，周末与 A 跑通「注册 → 登录 → 建课」端到端链路。

### 第 2 周：确定性排期算法 + 边界单测
- [ ] 实现纯函数 `scheduler.ts`（含统一后的 100%/120% 容量与顺延压缩策略）。
- [ ] 编写 ≥15 条排期算法 Jest 单元测试（覆盖：明天考试、两门同天、可用时长为 0、错过 3 天、改期/删课、防重复排入等）。
- [ ] 完成 `POST /plans/generate`、`GET /plan/today`、`PATCH /plan/items/:id` 后端接口。

### 第 3 周：计划/今日页 + 本地通知 + 进度接口
- [ ] 完成**屏幕 5（计划/今日页 + 周视图切换）**，接通任务完成/跳过与重新生成计划。
- [ ] 实现 `expo-notifications` 本地通知并在真机验证“修改计划后通知更新”与“删除课程后通知取消”。
- [ ] 完成 `GET /me/progress` 与每日学习时长设置接口，交付 A 接入屏幕 8。

### 第 4 周：动态重规划闭环 + 安全/集成测试（功能冻结）
- [ ] 实现 `masteryService.recordAndReplan`（事务 + 幂等键防重规划），与 C 的 Quiz 判分接口联调跑通核心闭环。
- [ ] 编写 Jest + Supertest 集成测试（覆盖重复注册 409、弱密码 400、错密码 401、无 Token 401、越权 403、非法日期 400、生成计划 200、Quiz 触发重规划、级联删课 204）。
- [ ] 周末随全队冻结功能。

### 第 5 周：性能压测 + Pilot 缺陷修复
- [ ] 使用 `autocannon`（50 并发 / 10 秒）压测 `GET /plan/today` 与 `GET /courses`，验证 `p95 < 300ms` 并输出 p50/p95/p99 数据。
- [ ] 配合 A 的 5–8 人 Pilot 反馈修复排期边界、通知与鉴权相关 Bug。

### 第 6 周：报告撰写与验收
- [ ] 撰写报告 System Design（总体架构、ER 图、排期与重规划算法）、Implementation（安全与排期核心片段）及 Testing（单测/集成测试与缺陷修复案例）章节。
- [ ] 协助核验干净机器本地运行后端 + 迁移流程无报错。

---

## 四、测试、报告与 Git 提交归属

- **测试负责**：排期与掌握度单元测试（Jest）、Auth/越权/计划/重规划集成测试（Supertest）、接口延迟性能实验（`autocannon`）。
- **报告负责章节**：2 Requirements（FR/NFR）、3 System Design（架构/ER/API/排期算法）、4 Implementation（鉴权与排期）、5 Testing（单测与集成测试）、6 Evaluation（接口性能）。
- **Git 提交规范**：独立分支按功能提 PR，每周持续分散提交，例如：
  - `feat(auth): add JWT access/refresh rotation and requireOwner middleware`
  - `feat(scheduler): implement deterministic multi-course planner with 120% rollover cap`
  - `test(scheduler): cover same-day exams, zero-hour day, and missed-task rollover`
