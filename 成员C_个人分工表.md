# CS385FZ 期末复习规划助手 — 成员 C 个人分工表

- **项目名称**：Finals Week Review Planner（期末复习规划助手）
- **角色定位**：主力开发 2 — PDF 解析与 AI 管线 + 资料/复习/答疑业务页 + CI 与云端部署
- **工作量占比**：约 **37%**
- **核心目标**：打通「上传 PDF → 按页解析/分块 → 主题抽取 → 摘要卡 & Quiz → 判分触发重规划」的内容与 AI 流水线，提供可靠的 `DEMO_MODE` 兜底、页码引用校验（`sourcePage` / `NOT_FOUND`）、CI 自动化与线上部署环境。

---

## 一、负责模块与目录归属

### 1. 前端业务屏幕（共 4 屏，其中答疑页为 P1 第一顺位）

| 屏幕编号 | 屏幕名称 | 优先级 | 核心功能与交互 | 必须覆盖的三态 |
| :---: | :--- | :---: | :--- | :--- |
| **屏幕 3** | 课程详情 | **P0** | 展示课程已上传资料及解析状态、主题复习大纲（重要性/难度/时长/来源页码）、跳转上传/复习与“生成计划”按钮 | 加载 / 空状态 / 失败重试 |
| **屏幕 4** | 上传资料 | **P0** | `expo-document-picker` 选择 PDF；`FormData` 上传（不手动设 Content-Type）；轮询 `GET /jobs/:id` 展示解析与抽取进度；失败重试 + **“手动输入主题”兜底入口** | 上传中 / 解析中 / 失败 / 成功 |
| **屏幕 6** | 复习（摘要卡 + Quiz） | **P0** | **直接复用成员 A 的翻卡展示组件**；3 题 Quiz 作答、提交期间禁用按钮防重复提交；展示判分、解析与来源页码；提交成功后刷新计划查询（invalidate） | 加载 / 空状态 / 提交中 / 错误 |
| **屏幕 7** | 答疑（单轮 RAG） | **P1** | 单轮问题输入、展示带 `[1][2]` 编号引用的回答；点击引用弹出原文片段与页码；资料外问题清晰展示 `NOT_FOUND`；页面固定显示“学习辅助，不用于实时考试”提示 | 加载 / 错误 / `NOT_FOUND` / 成功 |

### 2. 后端 PDF 解析、异步任务与 AI 管线（`server/`）

- **文件上传与分页解析（`materials`、`jobs`、`lib/pdf.ts`、`lib/chunk.ts`）**：
  - `POST /api/v1/courses/:id/materials`（`multer` 内存/云存储校验：仅 PDF、≤ 20MB；**上传立即返回 `PENDING + jobId`，`pageCount` 待 Worker 解析完成后回填**）
  - 使用 **`pdfjs-dist`** 按页抽取文本并统一为 **1-based 页码**（规避标准 `pdf-parse` 合并全文及页码偏移 1 页的隐患）
  - 按 500–800 tokens 切块（100 tokens overlap），过滤空页，保留 `materialId` 与 `page`
  - 进程内顺序 Worker 处理 Job（`PENDING → PROCESSING → READY / FAILED`），**服务端启动时自动复位上次崩溃残留的 `PROCESSING` 任务**；提供 `GET /api/v1/jobs/:id` 与失败重试接口。
- **LLM & Embedding 管线（`server/src/ai/`、`rag/`）**：
  - **LLM Provider 抽象**：支持 OpenAI-compatible（DeepSeek / Qwen / OpenAI），**注意：若主模型选用 DeepSeek，需单独配置 Qwen / OpenAI 兼容的 Embedding 接口**。
  - **结构化输出与守门员（Guardrails）**：
    - 主题抽取（`GET /api/v1/courses/:id/topics`）：抽取 8–12 个主题（含 `importance/difficulty/minutes/sourcePage`），JSON 解析失败自动重试 1 次，仍失败退回标题规则切分或手动输入兜底
    - 摘要卡与 Quiz 生成（`GET /api/v1/topics/:id/review`）：每主题 ≥ 5 张卡 + 3 题 Quiz，校验 `sourcePage` 不越界
    - Quiz 判分（`POST /api/v1/review/attempts`）：判分并写入 `Attempt`，携带幂等键调用成员 B 的 `masteryService.recordAndReplan`
    - 单轮 RAG 答疑（**P1**，`POST /api/v1/courses/:id/ask`）：Chunk Embedding 存 Postgres `Float[]`，Node 内存计算余弦相似度取 Top 5，回答仅允许引用 `[1]–[5]`，低于实测阈值严格返回 `NOT_FOUND`
  - **成本控制与演示兜底**：按 `promptVersion + 输入 hash` 缓存结果；配置每用户 LLM 限流；内置 **`DEMO_MODE` fixtures**（预生成主题/卡片/Quiz/答疑结果，断网或 API 异常时仍可完整演示闭环）。

### 3. CI、种子数据与云端部署（`.github/`、`seed/`）

- **GitHub Actions CI**：在 PR 上自动运行 `lint`、`typecheck`、单元测试与集成测试（配 Postgres service）。
- **云端环境部署**：配置 Neon PostgreSQL、Render/Railway 后端部署（管理 `.env` / 环境变量与 Cloudinary 对象存储，避免免费实例重启丢失上传文件）。
- **种子与演示数据（`seed/`）**：准备 2 门课真实文本型 PDF（`demo-course-1.pdf`、`demo-course-2.pdf`）、`fixtures.json` 与 `seed.ts`（含 3 个演示账号与混合状态数据）。

---

## 二、协作边界与防冲突纪律

- **与成员 A 的交界**：
  - 屏幕 3/4/6/7 全部基于 A 的 Design Token 与公共组件开发；屏幕 6 直接引入 A 交付的翻卡纯展示组件，确保风格统一。
- **与成员 B 的交界**：
  - 第 1 周第 2 天与 B 共同冻结 `schema.prisma`（重点确认 `Material`、`Job`、`Chunk`、`Topic`、`Card`、`QuizQuestion`、`Attempt`、`ChatMessage` 字段）与接口契约。
  - 屏幕 3/4/6/7 统一使用 B 封装的 `apiClient` 和 TanStack Query hooks。
  - `POST /review/attempts` 判分后调用 B 的 `masteryService.recordAndReplan(...)` 完成重规划，不直接写排期表逻辑。
- **代码目录归属**：维护 `server/src/routes/{materials,jobs,topics,review,qa}.ts`、`server/src/services/{material,topic,review,rag}.ts`、`server/src/ai/`、`server/src/lib/{pdf,chunk,citations}.ts`、`.github/`、`seed/` 及屏幕 3/4/6/7。

---

## 三、六周个人执行清单

### 第 1 周：基础设施 + `DEMO_MODE` 占位链路
- [ ] 配置 Neon PostgreSQL 线上库、GitHub Actions CI 工作流（lint/typecheck/test）与 `.env.example`。
- [ ] 与 B 共同冻结 `schema.prisma` 与 API 契约。
- [ ] 搭好 LLM Provider 抽象与 `DEMO_MODE` fixtures + `seed/` 演示 PDF，**第 3 天让全队跑通“上传 → 占位主题列表”链路**。

### 第 2 周：PDF 分页解析 + 异步 Job + 主题抽取
- [ ] 实现 `pdfjs-dist` 逐页提取（1-based 页码）、Chunk 切分（含单测）与进程内 Job Worker（含重启恢复）。
- [ ] 完成主题抽取管线（含 JSON 校验/重试与“手动输入主题”兜底接口）。
- [ ] 完成**屏幕 3（课程详情页）**与**屏幕 4（上传资料与 Job 进度轮询页）**，用 2 份真实课件 PDF 验收页码对齐。

### 第 3 周：摘要卡 & Quiz 生成 + 复习页
- [ ] 完成摘要卡（≥5 张/主题）与 Quiz（3 题/主题）生成、缓存及来源页码越界校验。
- [ ] 完成 `GET /topics/:id/review` 与 `POST /review/attempts` 判分接口。
- [ ] 接入 A 的翻卡组件完成**屏幕 6（复习与 Quiz 页）**，确保提交禁用防重与来源页展示。

### 第 4 周：闭环串联 + P1 单轮引用答疑 + 云端部署（功能冻结）
- [ ] 将 Quiz 判分与 B 的 `masteryService.recordAndReplan` 联调打通，完成“错 2 题 → 次日多 20 分钟”核心闭环。
- [ ] 前半周实现 **P1 单轮 RAG 答疑**（单独配置 Embedding、Node 余弦检索、`NOT_FOUND` 阈值）与**屏幕 7（答疑页）**；若进度紧张则优先保证核心闭环与引用不破。
- [ ] 完成 Render/Railway 后端部署与冷启动预热验证，周末随全队冻结功能。

### 第 5 周：AI 质量评测 + 集成测试 + 修复 Bug
- [ ] 准备 20 条人工审核集（10 资料内 / 5 资料外 / 5 边缘），完成 AI 质量评测与阈值校准（目标：引用准确率 ≥ 90%、资料外拒答 100%、JSON Schema 合规 ≥ 98%）。
- [ ] 记录 20 页 PDF 解析/抽取各阶段耗时与 20 题 RAG 端到端耗时、token 与单次成本。
- [ ] 补齐上传校验（非 PDF 400、超 20MB 413）、Chunk/引用校验单测与答疑 `NOT_FOUND` 集成测试；修复 Pilot Bug。

### 第 6 周：报告撰写与干净环境复现验证
- [ ] 撰写报告 Implementation（PDF 解析/异步 Job/AI 管线/RAG 与 `DEMO_MODE`/部署）、Testing（AI 质量评测与预期缺陷修复）及 Evaluation（Job/RAG 延迟与成本）章节。
- [ ] 在干净机器上按 README 从零演练一次后端安装 + `seed` + App 联调，确保演示不依赖本机缓存。

---

## 四、测试、报告与 Git 提交归属

- **测试负责**：Chunk 切分与引用校验单元测试（Jest）、上传文件类型/大小与答疑 `NOT_FOUND` 集成测试（Supertest）、20 题 AI 质量人工评测、Job 与 RAG 性能/成本统计。
- **报告负责章节**：3 System Design（Agent 七阶段闭环）、4 Implementation（PDF/AI/RAG/部署）、5 Testing（AI 质量与缺陷故事）、6 Evaluation（Job 与 RAG 延迟/成本）、7 Conclusion & Future Work（历年卷/OCR/多轮聊天等未做项）。
- **Git 提交规范**：独立分支按功能提 PR，每周持续分散提交，例如：
  - `feat(pdf): extract 1-based page text via pdfjs-dist with overlap chunking`
  - `feat(ai): add topic/card/quiz pipeline with JSON schema guardrails and DEMO_MODE`
  - `test(rag): verify citation bounds and NOT_FOUND refusal on out-of-scope queries`
