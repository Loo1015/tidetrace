# 汐迹 · Tidetrace

> 潮落有汐迹，心中有希冀。本地优先、永不锁死记忆的个人人生时间线与照片回忆录工作台。

- **开源服务端与 MCP**：[`Loo1015/tidetrace-server`](https://github.com/Loo1015/tidetrace-server)
- **官方宣传与文档站**：[`Loo1015/tidetrace-website`](https://github.com/Loo1015/tidetrace-website)
- **历史纯原生零构建封存母本**：已永久打标保留在 `git tag v0.2.0-vanilla`。

## 工作区目录（pnpm workspace）

- `packages/core`：唯一领域真源（档案 v1 Schema、校验修复、领域操作、同步与 API 客户端、EXIF 与 ZIP 管线）
- `packages/engines`：框架无关视觉与物理引擎（天空画布、时间线惯性滚动、星图力导向、弹簧物理）
- `packages/ui-tokens`：四套暮光主题变量、四层标准卡片 Token 与内联 SVG 矢量库
- `apps/web`：PC Web 桌面工作台（Vite + React 19 + TypeScript）
- `apps/mobile`：Capacitor 原生 App 壳层（iOS / Android）
- `apps/miniprogram`：P2 规划的轻量微信小程序采集端
- `contracts/`：从 `tidetrace-server/contracts/` 同步锁定的 OpenAPI 与 Schema 契约
- `tests/`：仓级契约测试、集成测试、Playwright E2E 回归与脱敏测试样本
- `docs/`：前端架构、ADR 决策、品牌与设计规范、功能规格与发版日志
- `scripts/`：架构红线门禁（`check-architecture.mjs`）与契约同步脚本（`sync-contracts.mjs`）

## 本地开发与验证

```bash
pnpm install
pnpm verify
pnpm dev
```

## 开源协议

本项目采用 **GNU AGPL-3.0** 协议开源（见 [LICENSE](LICENSE)）。版权所有者保留官方 App Store / 小程序与商业双许可分发权利。
