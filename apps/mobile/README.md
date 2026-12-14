# @tidetrace/mobile

汐迹（Tidetrace）Capacitor 移动端原生壳层适配器与运行时契约包（iOS / Android）。

## 架构定位与依赖约束

- **单向依赖**：`apps/mobile` 仅依赖 `@tidetrace/core`（绝不反向导入 `apps/web`），可与 Web 壳层共享完整领域模型、校验与媒体管线。
- **零 `@capacitor/*` 锁文件耦合**：所有原生能力均以纯 TypeScript 运行时桥接契约对接 `globalThis.Capacitor`，在 Node Vitest 与浏览器环境下无需安装原生 SDK 即可全量验证。
- **核心模块**：
  - `src/runtime.ts`：Capacitor 运行时探测（含原型链键拦截）与 3 字节对齐纯 TS Base64 编解码。
  - `src/native-fs.ts`：路径穿越防护（`resolveSafeRelativePath`）、Capacitor v5–v7 `Filesystem` 驱动（兼容 `FileInfo[]` 与 `Blob`）及内存测试驱动。
  - `src/native-store.ts`：与桌面 `FolderStore` v1 字节级哈希兼容的 `NativeStore`，实现 `AtomicBeatAppendStore`、串行写队列、幂等 `clientOpId` 追加、崩溃窗口自愈及损坏提交只读回退。
  - `src/native-media-transcoder.ts`：硬件照片预览、视频封面与 1080p 视频单通道转码适配器（内置私有串行队列防重入死锁）。
  - `src/native-photo-picker.ts`：合规相册选取器与系统分享入口，优雅适配 iOS Limited Access 与 Android 免权限 Photo Picker，支持本地 EXIF 与 HEIC 原生元数据回退。
  - `src/back-stack.ts`：严格优先级系统返回栈与原生返回键 / `popstate` 绑定。

## Capacitor 插件注册名

| 插件名 | 对应适配器 | 说明 |
|---|---|---|
| `Filesystem` | `createCapacitorFilesystemDriver` | 官方 Capacitor Filesystem（默认 `directory: 'DATA'`、`rootDir: 'tidetrace-archive'`） |
| `App` | `bindCapacitorBackButton` | 官方 Capacitor App，监听 Android 物理/手势 `backButton` 事件 |
| `TidetraceMedia` | `createCapacitorMediaPluginDriver` | 自定义硬件媒体插件（`encodePhotoPreview` / `captureVideoPoster` / `transcodeVideo1080p`） |
| `TidetracePhotoPicker` | `createCapacitorPhotoPickerDriver` | 自定义合规相册与系统分享插件（`checkPermission` / `pickMedia` / `getIncomingShare` / `clearIncomingShare`） |

## Android `backButton` 与 iOS `popstate` 协同

`MobileNavigationStack` 严格按 `lightbox (4) → modal (3) → drawer (2) → detail (1) → non-root tab (0) → root tab (false)` 逐层退栈：

- **Android**：使用 `bindCapacitorBackButton(App, stack, onRootBack)` 接管系统返回键；若在 `addListener` 异步解析前已调用 `unbind()`，会自动移除迟到句柄并忽略回调。
- **iOS**：使用 `bindWindowPopState(window, stack, onRootBack)` 配合 `history.pushState` 承接左缘右滑返回，与 Android 共享同一套 `MobileNavigationStack` 状态。
- 栈空即表示回到根一级 Tab，`handleBackButton()` 返回 `false`，交由 `onRootBack` 决定是否退出应用或执行默认导航。

## 打包与原生同步流程

`capacitor.config.ts` 指向 `apps/mobile/dist` 并已开启严格安全基线（`androidScheme: 'https'`、`iosScheme: 'capacitor'`、`cleartext: false`、`allowMixedContent: false`、`webContentsDebuggingEnabled: false`、`contentInset: 'automatic'`、`preferredContentMode: 'mobile'`）：

```powershell
# 1. 构建前端 Web 产物
npx pnpm@10.12.1 build

# 2. 将 apps/web/dist 同步复制到 apps/mobile/dist
Remove-Item -Recurse -Force apps/mobile/dist -ErrorAction SilentlyContinue
Copy-Item -Recurse apps/web/dist apps/mobile/dist

# 3. 同步到原生 iOS / Android 工程（需在已初始化 Capacitor 原生宿主环境执行）
Set-Location apps/mobile
npx cap sync
```

## P2 零拷贝 File-URI 演进预留

当前 P1 契约通过 3 字节对齐 Base64 桥接确保与 Capacitor v5–v7 Web/Native 一致性并严格受 `MAX_MEDIA`（64 MiB）约束。P2 阶段可在 `NativeMediaPluginDriver` 与 `NativePhotoPickerDriver` 的请求/响应契约上增量扩展可选 `fileUri` 字段，使大图与 1080p 视频直接通过原生本地文件路径交接至 `Filesystem` 存储，实现 JS 桥接层零拷贝。
