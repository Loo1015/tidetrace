# 汐迹（Tidetrace）工程决策与排障日志（求职复盘弹药库）

> **人机分工纪律（80/20）**：
> - **🟢 80% 体力与非主线区（Agent 全自动）**：移动端 CSS/手势/页面适配、后端常规 CRUD 样板、部署模板。
> - **🔴 10% 核心面试防问穿区（A 档，本人亲手写/调）**：Agent Pydantic Schema、原始 LLM 调用与四岗核心 Prompt、15–20 条评测题集（Bad Case Eval）、MCP Tool 签名与 Docstring。
> - **🟡 10% 工程可靠性关键区（B 档，Agent 起稿 + 5 分钟双门禁）**：原子追加与 409 冲突、SSE 流式与限流重试、HttpOnly Cookie 鉴权、Nginx 调优。每次通过「先预测再盲改 + `git diff` 口述」后，把真实决策与踩坑沉淀在下表。

---

## 架构决策记录（ADR）

### ADR-001 · 同源 `HttpOnly Cookie` 鉴权 + 私人媒体 `private immutable` 缓存
- **背景**：前端直接通过原生 `<img src="/api/media/{sha256}">` 与 `<video>` 渲染私人回忆，若使用 `localStorage` + `Authorization: Bearer` 头，媒体标签无法自动携带鉴权头，强行 `fetch + Blob URL` 会导致移动端双倍内存占用且丢失视频 HTTP `Range` 分段播放。
- **决策**：Nginx 同源收敛静态与 `/api/*`，签发 `HttpOnly + Secure + SameSite=Lax` Cookie；媒体响应头严格使用 `Cache-Control: private, max-age=31536000, immutable`（禁止 `public`，防止共享代理误缓存私人照片）。

### ADR-002 · 整包乐观锁 + 单条瞬间原子追加（`POST /api/archive/beats`）
- **背景**：电脑端浏览时间线同时手机端随手记一笔时，全量 `PUT /api/archive` 极易触发 `409 Conflict`，让用户二选一覆盖会丢数据。
- **决策**：保留全量 `PUT`（带 `expected_version` 乐观锁）用于大纲重排与旧条目编辑；新增带幂等 `client_op_id` 的 `POST /api/archive/beats` 事务追加接口，消灭日常 90% 的双端写冲突。

### ADR-003 · 前后台双 Agent「察言观色」分流 + 四岗多模型路由
- **背景**：短快记（甩图+一句话）追求一步入库怕绕路；长倾诉追求情绪陪伴怕中途弹填表卡打断。
- **决策**：引入轻量意图路由器，自动区分「快记直达」与「陪伴倾听（后台静默提取、收尾交付草稿卡）」，并留手动纠偏开关；后端用统一 `ModelRouter` 隔离 ASR / 意图路由与填表 / 前台共情 / 文案润色四岗模型，兼顾低成本与“人味”。

### ADR-004 · 移动端 Web 防 OOM 与 26 MB 字体切割（2026-11-25 已落地）
- **改动**：`frontend/style.css` 移除 26 MB `LXGWWenKaiScreen.ttf` 远程引用，仅加载 1.1 MB 子集 `LLWenKai-subset.woff2` + 系统楷体兜底；`frontend/portable.js` 将 `processFile` 接入串行队列 `enqueueMedia`，显式 `bitmap.close()` 并清零 `canvas.width/height` 释放 iOS Safari 显存，补齐 WebP → PNG 降级。

---

## 排障与评测迭代记录（待阶段 B/D 实战补充）

| 日期 | 触发场景 / Bad Case | 根因定位 | 修复方案与量化效果 |
|---|---|---|---|
| *(占位)* | *(如：意图路由误把长倾诉判成快记)* | *(待记录)* | *(待记录)* |
