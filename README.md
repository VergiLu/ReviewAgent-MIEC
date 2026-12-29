# ReviewAgent-MIEC · Finals Week Review Planner

**CS385FZ（2026–2027 S1）期末复习规划助手** —— 面向多门期末考试并行备考场景的移动端全栈应用，将课程 PDF 资料转化为结构化复习大纲、跨课程错峰学习计划与测验驱动的动态重规划闭环。

---

## 项目目标（Sprint 0–6）

1. **账号与课程管理**：邮箱密码认证（JWT Access/Refresh 轮换）与多门期末课程管理（考试日期、学分权重、颜色标识、倒计时）。
2. **PDF 逐页解析与主题抽取**：异步上传课程 PDF（≤ 20 MB），通过 `pdfjs-dist` 严格提取 **1-based 页码**并分块，抽取带重要性、难度、预计时长与来源页码的结构化主题，同时提供手动主题兜底。
3. **确定性多课程错峰排期**：纯函数排期引擎按考试紧迫度、学分与掌握度归一化分配每日预算，严格满足考前截止、常规容量 `≤ 100%`、顺延容量 `≤ 120%`、防饿死、错峰限额及 `+1/+3/+7` 间隔复习约束。
4. **复习测验与动态重规划（MVP 核心亮点）**：每主题生成带来源页码的摘要卡（≥ 5 张）与 3 题 Quiz；提交判分后以幂等事务更新 `Topic.mastery`，按正确率自动调整未来 2–3 天计划（`< 60%` 追加 20 分钟复习并压缩低优新学任务，`> 85%` 降频）。
5. **P1 体验增强**：`expo-notifications` 本地复习与考前 7/3/1 天提醒；基于独立 Embedding 的单轮带页码引用 RAG 答疑（资料外问题严格返回 `NOT_FOUND`）。

---

## 技术栈

| 层级 | 技术选型 |
| :--- | :--- |
| **移动端** | React Native + Expo（Expo Router）、TypeScript、TanStack Query、Zustand、React Hook Form + Zod |
| **后端服务** | Node.js + Express、TypeScript（`routes → services → repositories`）、Prisma 6、PostgreSQL（Neon） |
| **解析与 AI** | `pdfjs-dist`（1-based 分页提取）、独立 Chat LLM 与 Embedding Provider（OpenAI-compatible）、`LlmCache`、`DEMO_MODE` 离线兜底 |
| **工程质量** | 共享 Zod + TypeScript 契约（`shared/contracts/`）、Jest / Supertest、GitHub Actions CI |

---

## 文档与契约索引

### 规划与课程文档
- [项目规划报告（Finals Week Review Planner）](./CS385FZ_项目规划报告_Finals_Week_Review_Planner.pdf)
- [课程任务书（CS385FZ Final Report Brief）](./CS385FZ%20Final%20Report.pdf)
- [敏捷开发推进计划（Sprint 0–6 功能顺序与 DoD）](./敏捷开发推进计划.md)

### 团队个人分工表
- [成员 A 个人分工表](./成员A_个人分工表.md) —— UI/UX 规范、基础组件库、登录/课程/我的页、UX 评测与交付统筹
- [成员 B 个人分工表](./成员B_个人分工表.md) —— 全栈底座、认证/课程/进度接口、多课程排期算法与动态重规划、计划页与本地通知
- [成员 C 个人分工表](./成员C_个人分工表.md) —— PDF 异步解析与 AI/RAG 管线、课程详情/上传/复习/答疑页、CI 与云端部署

### Sprint 0.1 冻结设计契约（唯一真相源）
- [Sprint 0.1 冻结设计契约文档](./docs/contracts/sprint-0-contract.md)（含 5 项架构缺口修正 ADR、全量 REST API 规范、排期算法与 B↔C 服务约定）
- [冻结 Prisma 数据模型](./server/prisma/schema.prisma)
- [共享 TypeScript + Zod 契约目录](./shared/contracts/)（总出口：[index.ts](./shared/contracts/index.ts)）

---

## 本地开发快速开始

使用 Node.js 22（与 CI 一致）、npm 和 PostgreSQL 16。在仓库根目录执行以下命令，三个 workspace 共用同一份锁文件。

```bash
npm ci
npm run prisma:generate
```

首次启动时，将 [.env.example](./.env.example) 复制为根目录的 `.env`。已有配置请直接补齐缺失项。

- `DATABASE_URL` 指向自己的开发库。如果使用已完成首次迁移的团队库，直接启动服务即可。新建的空库需要先运行 `npm run prisma:migrate:deploy`。
- 为 `JWT_ACCESS_SECRET`、`JWT_REFRESH_SECRET`、`PASSWORD_PEPPER` **分别**生成随机值。可运行三次 `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`。连接同一用户库的服务实例需保持配置一致，尤其要妥善保管 `PASSWORD_PEPPER`，更换后旧密码将无法验证。密钥只放服务端。
- 本地演示设 `DEMO_MODE=true`，主题抽取使用 [fixtures](./seed/fixtures.json)，无需外部 API Key。注册和课程仍写入数据库。使用真实模型时，分别配置 `LLM_*` 和 `EMBEDDING_*`。

在两个终端里分别启动后端和 Expo。

```bash
npm run dev:server
npm run dev:app
```

健康检查为 [GET /api/v1/health](http://localhost:4000/api/v1/health)。Expo Web 可按 `w` 启动，默认 API 为 `http://localhost:4000/api/v1`。Android 模拟器可在 `app/.env` 设置 `EXPO_PUBLIC_API_URL=http://10.0.2.2:4000/api/v1`。真机改为同一局域网内开发机的 IP，修改后重启 Expo。

### 验证

```bash
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
```

`npm test` 运行服务端 Jest 与客户端测试。要包含数据库集成测试，在当前终端导出独立测试库的 `DATABASE_URL` 和 `RUN_INTEGRATION_TESTS=1`，先执行 `npm run prisma:migrate:deploy`，再执行 `npm test`。测试会创建并清理用户、课程和上传文件。GitHub Actions 在推送到 `main`、向 `main` 提交 PR 或手动触发时使用独立的 PostgreSQL 服务。

手动验收可注册账号，创建课程，再上传 [Database Systems](./seed/demo-course-1.pdf) 和 [Operating Systems](./seed/demo-course-2.pdf)。两份 PDF 各 6 页，演示模式下各生成 8 个带来源页码的主题。也可在上传页直接输入主题，或在解析失败后补录。

---

## 当前迭代进展

- **Sprint 0.1（契约冻结）**：已完成并冻结 5 项设计缺口修正、`server/prisma/schema.prisma` 与 `shared/contracts/` 全量前后端共享契约。
- **Sprint 0.2–0.3（行走骨架与工程底座）**：已初始化 npm workspaces 与 `server/` Express/TS 行走骨架（统一 `{ data, error, meta }` 响应信封、`GET /api/v1/health`、环境变量校验、Jest + Supertest 单测）；已配置 `.env.example`、GitHub Actions CI、`DEMO_MODE` fixtures 底座（`seed/fixtures.json` + 2 份演示 PDF）与 LLM/Embedding Provider 抽象。
- **Sprint 1–2（成员 C 部分）**：完成文档解析与主题内容管线——`GET/POST /api/v1/courses/:id/materials`（仅 PDF、≤ 20 MB，异步返回 `PENDING + jobId`）、进程内顺序 Job Worker（启动时复位崩溃残留的 `PROCESSING` 任务）、`GET /api/v1/jobs/:id` 与 `POST /api/v1/jobs/:id/retry`；`pdfjs-dist` 1-based 逐页提取、500–800 token 分块（100 token overlap）与引用越界守门员；LLM 主题抽取（8–12 个主题，JSON schema 失败重试一次，仍失败回退标题规则切分）、手动主题兜底 `POST /api/v1/courses/:id/topics`、重新抽取 `POST /api/v1/courses/:id/topics/regenerate` 与 `DEMO_MODE` 占位主题；屏幕 3（课程详情）与屏幕 4（上传资料 + Job 轮询 + 失败重试 + 手动主题弹层）已按 A 的 Design Token / 组件 / i18n 落地于 `app/src/screens/` 与 `app/app/course/`。
- **Sprint 0 集成（`feat/sprint-0-integration`）**：统一采用成员 B 的 Expo Router `app/` 骨架（`app/package.json`、`_layout.tsx`、`(auth)`/`(tabs)`、babel/metro/tsconfig）并叠加成员 A 的 Design Token / 组件 / i18n（`_layout.tsx` 已包 `I18nProvider`）与 C 的屏幕 3/4；三端 workspace 包名统一为 `@review-agent/{shared,server,app}`，默认端口统一为 **4000**（`app/src/config/env.ts` 与 server `.env.example` 一致），app 依赖已加入 `expo-document-picker`；`typecheck` 覆盖 shared + server + app。

### Sprint 1–2 成员 B 联调说明

| 任务 | 已接入的功能 | 代码入口 |
| --- | --- | --- |
| 1.1 认证 | 注册、登录、刷新、退出与 `GET /me`。访问令牌 15 分钟，刷新令牌 7 天，每次刷新撤销旧会话。注册和登录分别限流。 | [认证服务](./server/src/services/auth.ts) · [中间件](./server/src/middleware/auth.ts) |
| 1.2 移动端 | Expo Router 登录保护、TanStack Query 会话与课程 hooks。401 并发请求共用一次刷新，退出时清理缓存。Android / iOS 使用 SecureStore，Web 仅保留当前页面内存，刷新页面后需重新登录。 | [API 客户端](./app/src/api/apiClient.ts) · [Hooks](./app/src/hooks/index.ts) |
| 1.4 课程 | `GET/POST /courses`、`GET/PATCH/DELETE /courses/:id`。考试日期为必填日历日期。读取和修改均校验归属，删除级联记录后清理 PDF。 | [课程服务](./server/src/services/course.ts) · [集成测试](./server/tests/integration/courses.test.ts) |
| 2.5 排期 | 纯函数 `scheduler.generatePlan` 和 `scheduler.replanForTopic`，覆盖多门考试、常规和顺延容量、间隔复习、考前缓冲、已完成任务及测验反馈。 | [排期引擎](./server/src/services/scheduler.ts) · [输入输出契约](./shared/contracts/services.ts) |

接口统一以 `/api/v1` 为前缀。登录页、课程管理和退出入口复用成员 A 的组件与中英文文案。成员 C 的课程详情与上传页复用同一套登录会话，文件通过 FormData 上传。课程详情返回真实资料和主题，演示模式下的占位主题仅供预览。

Sprint 2 交付排期计算和边界测试。调用方需处理 `warnings` 中的容量不足或截止日期提示。计划持久化、`POST /plans/generate` 及今日计划页按[迭代计划](./敏捷开发推进计划.md)在 Sprint 3 接入。
