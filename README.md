# ReviewAgent-MIEC · Finals Week Review Planner

**CS385FZ（2026–2027 S1）期末复习规划助手** —— 面向多门期末考试并行备考场景的移动端全栈应用，将课程 PDF 资料转化为结构化复习大纲、跨课程错峰学习计划与测验驱动的动态重规划闭环。

---

## 项目核心闭环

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

> 环境要求：Node.js ≥ 20、npm（使用 npm workspaces：`shared` + `server`）。

```bash
# 1. 安装依赖
npm install

# 2. 准备环境变量（仓库根目录 .env 为唯一真相源；按需填写 DATABASE_URL 与 API Key）
cp .env.example .env

# 3. 生成 Prisma Client
npm run prisma:generate

# 4. 启动后端（默认 http://localhost:4000，健康检查 GET /api/v1/health）
npm run dev:server

# 5. 启动 Expo App（可选，API 默认指向 http://localhost:4000/api/v1）
npm run dev:app

# 6. 本地质量门禁（与 CI 一致）
npm run lint && npm run typecheck && npm test && npm run build
```

- **`DEMO_MODE=true`**：离线演示模式。主题抽取 / 摘要卡 / Quiz / 答疑全部读取 `seed/fixtures.json`（2 门演示课程 × 8 个主题，每主题 5 张卡 + 3 题 Quiz，含预置答疑与 3 个演示账号），无需任何外部 API Key；Embedding 使用确定性本地向量（`server/src/ai/embedding/demo.ts`），保证离线检索也可运行。
- **演示课件**：`seed/demo-course-1.pdf`（Database Systems）与 `seed/demo-course-2.pdf`（Operating Systems）各 6 页文本型 PDF，页码与 fixtures 中 `sourcePage` 严格对齐；修改 fixtures 后可执行 `npm run seed:pdf` 重新生成。
- **AI Provider 抽象**：`LLM_*`（Chat）与 `EMBEDDING_*`（Embedding）完全独立配置（`server/src/config/env.ts`、`server/src/ai/`）；`EMBEDDING_API_KEY` 缺省时回退 `LLM_API_KEY`。
- **CI**：`.github/workflows/ci.yml` 在 PR 上运行 `lint` / `typecheck` / `test` / `build`，并附带 PostgreSQL 16 service，自动执行 `prisma migrate deploy` 与数据库集成测试。

---

## 当前迭代进展

- **Sprint 0.1（契约冻结）**：已完成并冻结 5 项设计缺口修正、`server/prisma/schema.prisma` 与 `shared/contracts/` 全量前后端共享契约。
- **Sprint 0.2–0.3（行走骨架与工程底座）**：已初始化 npm workspaces 与 `server/` Express/TS 行走骨架（统一 `{ data, error, meta }` 响应信封、`GET /api/v1/health`、环境变量校验、Jest + Supertest 单测）；已配置 `.env.example`、GitHub Actions CI、`DEMO_MODE` fixtures 底座（`seed/fixtures.json` + 2 份演示 PDF）与 LLM/Embedding Provider 抽象。
- **Sprint 1–2（成员 C 部分）**：完成文档解析与主题内容管线——`GET/POST /api/v1/courses/:id/materials`（仅 PDF、≤ 20 MB，异步返回 `PENDING + jobId`）、进程内顺序 Job Worker（启动时复位崩溃残留的 `PROCESSING` 任务）、`GET /api/v1/jobs/:id` 与 `POST /api/v1/jobs/:id/retry`；`pdfjs-dist` 1-based 逐页提取、500–800 token 分块（100 token overlap）与引用越界守门员；LLM 主题抽取（8–12 个主题，JSON schema 失败重试一次，仍失败回退标题规则切分）、手动主题兜底 `POST /api/v1/courses/:id/topics`、重新抽取 `POST /api/v1/courses/:id/topics/regenerate` 与 `DEMO_MODE` 占位主题；屏幕 3（课程详情）与屏幕 4（上传资料 + Job 轮询 + 失败重试 + 手动主题弹层）已按 A 的 Design Token / 组件 / i18n 落地于 `app/src/screens/` 与 `app/app/course/`。
- **测试**：单元测试覆盖分块、PDF 1-based 提取、引用校验、主题抽取与回退、JWT 鉴权；集成测试（设置 `RUN_INTEGRATION_TESTS=1` 且提供 `DATABASE_URL` 时运行）覆盖上传 → 解析 → 8 主题 → 手动主题 → 重新抽取、非法/超大/损坏 PDF、401/403/404 与重试状态规则（共 13 suites / 53 tests）。
- **Sprint 0 集成（`feat/sprint-0-integration`）**：统一采用成员 B 的 Expo Router `app/` 骨架（`app/package.json`、`_layout.tsx`、`(auth)`/`(tabs)`、babel/metro/tsconfig）并叠加成员 A 的 Design Token / 组件 / i18n（`_layout.tsx` 已包 `I18nProvider`）与 C 的屏幕 3/4；三端 workspace 包名统一为 `@review-agent/{shared,server,app}`，默认端口统一为 **4000**（`app/src/config/env.ts` 与 server `.env.example` 一致），app 依赖已加入 `expo-document-picker`；`typecheck` 覆盖 shared + server + app。
- **依赖说明**：屏幕 3/4 目前由 `app/src/api/contentClient.ts`（fetch + FormData + Job 轮询；通过 `configureContentApi` 注入 Token）支撑，待成员 B 的 `apiClient` / SecureStore 落地后切换为 TanStack Query hooks；`GET /courses/:id` 与计划生成接口由成员 B 在 Sprint 1 实现。
