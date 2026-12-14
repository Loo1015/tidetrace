# Tidetrace (汐迹)

Local-first personal life timeline, photo/story archive, and long-term memory workbench.

- **Server & MCP repo**: [`Loo1015/tidetrace-server`](https://github.com/Loo1015/tidetrace-server)
- **Official website & docs**: [`Loo1015/tidetrace-website`](https://github.com/Loo1015/tidetrace-website)
- **Chinese README**: [README_ZH.md](README_ZH.md)
- **Legacy zero-build vanilla archive**: preserved permanently at Git tag `v0.2.0-vanilla`.

## Workspace Layout

- `packages/core` (`@tidetrace/core`): Archive v1 schema, validation, domain ops, sync/API client, EXIF & ZIP pipelines.
- `packages/engines` (`@tidetrace/engines`): Framework-agnostic visual & physics engines (sky canvas, timeline motion, starmap canvas, spring).
- `packages/ui-tokens` (`@tidetrace/ui-tokens`): Design tokens, 4 twilight themes, and inline SVG vectors.
- `apps/web` (`@tidetrace/web`): PC Web workbench (Vite + React 19 + TypeScript).
- `apps/mobile` (`@tidetrace/mobile`): iOS/Android App shell (Capacitor).
- `apps/miniprogram`: Planned lightweight WeChat Mini Program capture/viewer shell.
- `contracts/`: Locked OpenAPI & JSON Schema snapshots synced from `tidetrace-server`.
- `tests/`: Cross-package contract, integration, and Playwright E2E regression suites.

## Quick Start

```bash
pnpm install
pnpm verify
pnpm dev
```

## License

Copyright (c) 2026 Loo1015.

Licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)** — see [LICENSE](LICENSE).
The copyright holder retains rights to distribute official App Store / commercial builds under separate licensing.
