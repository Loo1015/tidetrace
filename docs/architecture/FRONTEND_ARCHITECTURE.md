# Tidetrace Client Frontend Architecture

## 1. 为什么拆成 Workspace 分层架构
旧版纯原生单文件（见 `git tag v0.2.0-vanilla`）把 11,000 行视图、状态、存储、Canvas 引擎揉进单一闭包，并产生了 517 处移动端 CSS `!important` 覆盖冲突。新版架构按「**领域与视图分离、引擎与框架分离、端壳与内核分离**」原则重建：

- **`packages/core`**：唯一数据真源（100% 兼容 `lifeline-archive` v1），供 PC Web、Capacitor App、后期微信小程序共用。
- **`packages/engines`**：保留汐迹独有的天空画布、时间线卷轴物理惯性、力导向人物星图与弹簧动效，与 React 解耦。
- **`packages/ui-tokens`**：基于原生 CSS `@layer reset, tokens, themes, base, components, views, overrides;` 彻底消除 `!important` 优先级战争。
- **`apps/web`**：PC Web 工作台（Vite + React 19 + TS）；手机浏览器访问时仅呈现轻量引导页（引流至 App / 小程序），彻底摆脱杂牌手机浏览器兼容泥潭。
- **`apps/mobile`**：Capacitor App 壳层，运行在可控 WebView 内，承接 5-Tab 移动体验与原生相册/硬件转码/`NativeStore`。

## 2. 迁移路线（参照 `v0.2.0-vanilla` 逐层平移）
1. **阶段 1**：将 `model.js`、`exif.js`、`portable.js`、`demo.js` 完整迁入 `packages/core` 并补齐 Vitest 覆盖率；
2. **阶段 2**：将天空画布、时间线物理、星图力导向迁入 `packages/engines`；
3. **阶段 3**：按业务域逐页重建 `apps/web/src/features/*`（`welcome` -> `archive` -> `memorial` -> `people` -> `starmap` -> `timeline` -> `desk` -> `agent-bot`），接通 Playwright E2E；
4. **阶段 4**：接入 `tidetrace-server`（`CloudStore` + 双 Agent 同源代理）与 `apps/mobile` Capacitor 原生能力。
