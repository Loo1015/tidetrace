# AGENTS.md — Tidetrace Client 协作红线

## 架构分层与单向依赖铁律
依赖只允许严格向下流动，由 `scripts/check-architecture.mjs` 自动守卫：
`apps/*` -> `packages/engines` / `packages/ui-tokens` -> `packages/core`

1. **`packages/core` 零 DOM / 零 React 依赖**：纯 TypeScript 领域逻辑，必须可在 Node Vitest 下直接单测。
2. **`packages/engines` 零 React 依赖**：Canvas / 物理动效只接收宿主 DOM 容器和回调，通过清理函数释放 RAF / 监听器。
3. **`apps/web/src/features/*` 域内隔离**：禁止一个 feature 直接 import 另一个 feature 的内部文件；跨页共用组件必须升格至 `apps/web/src/components/` 或 `packages/*`。
4. **严禁破坏设计气质与安全底线**：
   - 严禁使用 `innerHTML` / `insertAdjacentHTML` / `dangerouslySetInnerHTML`；
   - 严禁在 CSS 中写 `@import` 或引入外部 CDN 链接；
   - 严禁将 26MB `LXGWWenKaiScreen.ttf` 放进 `apps/web/public/fonts/`；
   - 严禁照搬后台默认 UI 皮肤，所有交互组件基于无样式原语 + `packages/ui-tokens` 四套主题皮肤构建。
5. **契约同步**：后端接口/模型变更后，运行 `pnpm sync:contracts` 并通过 `tests/contract/`。
6. **提交前必跑全量门禁**：`pnpm verify`。
7. **过程产物隔离**：临时截图、调试日志一律放 `D:\Studio\projects\Tidetrace\tidetrace-local\evidence\`，绝不进本仓。
