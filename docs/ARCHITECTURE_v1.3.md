# 汐迹（Tidetrace）Web 双端上线与云端架构定型方案（v1.3 最终版）

> **文档定位**：将《汐迹商业化与产品架构策划案 v1.0》的商业总纲，与当前「**10 人国内免梯子双端 Web 极速上线 + AI 应用岗求职工程背书 + 未来平滑商业化扩容**」的目标彻底对齐，作为本地团队（`codex` / `agy` / Hermes）直接开工的工程蓝图。
> **最终技术栈定型**：**Python + FastAPI + Pydantic + SQLite（WAL / 异步 SQLAlchemy）+ Nginx + Certbot + Docker Compose**；前端 100% 复用现有纯原生 JS 内核。
> **核心原则**：**本地数据与 ZIP 导出永久免费；云同步与内置零摩擦 Agent 收费；移除 App 内自填 Key（BYOK）；架构从第 1 天为完整注册鉴权、存储扩容、收费计量与求职面试亮点留好标准边界。**

---

## 一、 架构演进路线（三阶段平滑升级）

| 阶段 | 目标与规模 | 载体形态 | 后端与存储方案 | 账号与商业化动作 |
|---|---|---|---|---|
| **阶段 0：极速内测**<br>（当前，1–2 周上线） | 10 人以内种子用户，国内免梯子 PC/手机双端可用 | **PC + 手机双端 Web**（同源响应式纯 JS） | 香港/新加坡轻量机（2C2G/40GB）+ **Docker Compose（FastAPI + Nginx）** + SQLite + 本地目录存储 | 上线完整**邮箱 / 手机号验证码注册、登录与找回密码**（通过环境变量开启 `invite_only` 内测邀请码门控，防止陌生人白嫖 AI 额度），验证双端同步与 Agent 零摩擦记录 |
| **阶段 1：轻商业化试水**<br>（10 → 500+ 人） | 验证付费转化，跑通标准会员闭环 | Web 双端 + PWA 引导 | `StorageAdapter` 无痛切换至 **S3 / Cloudflare R2 对象存储**（直传 + CDN 强缓存）；开启每日异地自动备份 | 放开公开注册；上线**兑换码（卡密）核销收费**（爱发电/面包多/社群发码，免公司免备案）+ 空间/AI 配额硬拦截 |
| **阶段 2：正式规模化**<br>（500 → 5,000+ 人） | 兑现 v1.0 三级会员与开放生态飞轮 | **Capacitor 原生套壳 App**（解锁原生相册捞图、硬件视频转码、iCloud BYOS）+ Python 版免费 **`tidetrace-mcp`** | 数据层按需迁至云托管 **PostgreSQL** + 实体级增量同步；解锁高阶双轨原画云盘 | 注册个体户/公司 + ICP 备案 + 迁回大陆机房直连微信/支付宝官方支付 |

---

## 二、 基础设施与 Nginx 网关规范

采用国内生产环境最通用的 **Docker Compose + Nginx + Certbot** 架构，将前端静态资源、后端 API、媒体文件与 AI 代理统一收敛在同一 HTTPS 域名下，彻底消灭 CORS 跨域与现有 `index.html` 严格 CSP 冲突。

### 1. 服务器选址策略
* **规格**：腾讯云 / 阿里云轻量应用服务器（2C2G / 40GB SSD，约 24–34 元/月，免 ICP 备案）。
* **地域选择**：
  * 若 AI 代理主调国内模型（**通义千问 Qwen-VL / DeepSeek / 豆包**）：首选**香港**（国内三网延迟最低 ~40ms）。
  * 若需后端直连海外模型（**Gemini / OpenAI**）：务必选**新加坡**（~70ms，规避香港 IP 地区限制）。

### 2. Nginx 核心配置要点（面试高频工程细节）
* **HTTPS 自动续期**：使用 `certbot --nginx` 自动签发并续期 Let's Encrypt 证书，满足前端 `crypto.subtle` SHA-256 校验与 PWA 安全上下文要求。
* **同源静态托管**：前端静态文件直接由 Nginx 托管（或反代至 FastAPI），开启 `gzip` 压缩。
* **媒体强缓存**：`/api/media/` 路径透传或附加 `Cache-Control: public, max-age=31536000, immutable`，利用 SHA-256 内容不可变特性砍掉 80%+ 重复下行流量。
* **AI 流式输出（SSE）防缓冲**：针对 `/api/agent/` 路由务必显式关闭代理缓冲，避免大模型流式返回被卡顿：
  ```nginx
  location /api/agent/ {
      proxy_pass http://api:8000;
      proxy_buffering off;
      proxy_cache off;
      proxy_set_header Connection '';
      proxy_http_version 1.1;
      chunked_transfer_encoding off;
      proxy_read_timeout 120s;
  }
  ```

---

## 三、 数据库表结构设计（SQLite WAL + 异步 SQLAlchemy）

前期使用单文件 **SQLite（开启 `PRAGMA journal_mode=WAL;` 提升并发读性能）**，通过异步 SQLAlchemy + Alembic 隔离底层，未来迁至 PostgreSQL 仅需更换连接串。表结构从第 1 天即对齐完整注册鉴权与 v1.0 会员阶梯配额计量：

### 1. `users`（用户与配额表）
| 字段名 | 类型 | 说明 |
|---|---|---|
| `id` | String (UUID / PK) | 用户唯一标识 |
| `email` | String (Unique, Nullable) | 绑定邮箱（与 `phone` 至少填一项） |
| `phone` | String (Unique, Nullable) | 绑定手机号（E.164 格式如 `+86138...`） |
| `password_hash` | String (Nullable) | Argon2 / bcrypt 哈希密码（支持纯验证码登录时可空） |
| `plan` | String | `free` / `standard`（15–19元/月） / `heirloom`（35–48元/月） |
| `plan_expires_at` | DateTime (Nullable) | 会员到期时间（到期降级只读+可导出，**绝不删数据**） |
| `storage_used_bytes` | BigInteger | 当前已用云存储字节数（上传/删除时原子更新） |
| `storage_quota_bytes` | BigInteger | 空间上限（免费/内测/标准版默认 5–20 GB；高阶版 100–200 GB） |
| `ai_quota_used` | Integer | 本月已用内置 Agent 整理次数 |
| `ai_quota_limit` | Integer | 月度上限（`free`: 10 / `standard`: 150 / `heirloom`: 400） |
| `ai_quota_reset_at` | DateTime | 下次月度额度重置时间 |
| `created_at` | DateTime | 注册时间 |

### 2. `verification_codes`（邮箱/短信验证码表）
| 字段名 | 类型 | 说明 |
|---|---|---|
| `id` | String (PK) | 记录 ID |
| `target` | String (Indexed) | 邮箱地址或标准化手机号 |
| `channel` | String | `email` / `sms` |
| `purpose` | String | `register` / `login` / `reset_password` / `bind` |
| `code_hash` | String | 6 位验证码的 SHA-256 哈希（不存明文） |
| `attempts` | Integer | 错误尝试次数（超过 5 次立即作废防爆破） |
| `expires_at` | DateTime | 过期时间（建议 5 分钟有效） |
| `used_at` | DateTime (Nullable) | 核销时间（单次有效，用完即废） |
| `created_at` | DateTime | 发送时间（用于 60 秒冷却与每日上限统计） |

### 3. `archives`（档案元数据表）
| 字段名 | 类型 | 说明 |
|---|---|---|
| `id` | String (PK) | 档案 ID（一期默认单用户单主档案） |
| `owner_id` | String (FK -> `users.id`) | 归属用户 |
| `version` | Integer | 递增整数版本号，用于双端同步乐观锁 |
| `payload` | Text / JSON | 整份档案 JSON（遵循 `model.js`，**媒体仅存 `sha256`，绝不写死域名 URL**） |
| `updated_at` | DateTime | 最近更新时间 |

### 4. `media`（按 SHA-256 去重的媒体表）
| 字段名 | 类型 | 说明 |
|---|---|---|
| `id` | String (PK) | 记录 ID |
| `owner_id` | String (FK -> `users.id`) | 归属用户 |
| `sha256` | String (Indexed) | 联合 `(owner_id, sha256, tier)` 建唯一索引 |
| `tier` | String | `light`（1600px WebP / 1080p 放映版，默认） / `original`（未来高阶原片预留） |
| `storage_key` | String | 存储相对路径或对象存储 Key |
| `size_bytes` | BigInteger | 文件体积（计入 `storage_used_bytes`） |
| `mime` | String | MIME 类型 |

### 5. `redemption_codes`（冷启动兑换码 / 邀请码表）
| 字段名 | 类型 | 说明 |
|---|---|---|
| `code` | String (PK) | 16 位随机卡密（如 `TT-XXXX-XXXX-XXXX`） |
| `grant_plan` | String | `beta_invite`（内测注册邀请码） / `standard` / `heirloom` / `storage_pack` |
| `duration_days` | Integer | 有效延长天数（`0` / `30` / `365`） |
| `redeemed_by` | String (Nullable) | 核销用户 ID |
| `redeemed_at` | DateTime (Nullable) | 核销时间 |

### 6. `ai_usage_logs`（成本审计与防刷表）
* 字段：`id`、`owner_id`、`model`、`input_tokens`、`output_tokens`、`latency_ms`、`status`、`created_at`。用于核算单用户边际成本（控制在 v1.0 测算的 0.6–1.5 元/月以内）与排查模型异常。

---

## 四、 后端 5 组核心 API 规范（可直接交 Codex 实现）

### 1. 注册、验证与鉴权（`/api/auth/*`）
* **通知通道抽象 `NotificationAdapter`**：
  * **邮箱通道（零门槛即刻上线）**：接入 **Resend**（免费 3000 封/月）或 **阿里云邮件推送 / 腾讯企业邮 SMTP**，只需域名配置 SPF/DKIM 即可秒发验证码。
  * **短信通道（策略模式预留/即插即用）**：封装 `SmsProvider`（对接阿里云/腾讯云短信或合规聚合短信服务）。*注：国内云厂商短信签名目前严格核验企业/个体户主体与备案资质；若暂未办主体，可先通过环境变量 `ENABLE_SMS_AUTH=false` 仅开放邮箱注册，资质就绪后填密钥即刻点亮手机注册，代码零改动。*
* `POST /api/auth/send-code`：
  * 入参 `{ target, channel: "email"|"sms", purpose }`。
  * **防刷轰炸守卫**：单 `target` 60 秒冷却、单 `target` 每日最多 10 次、单 IP 每小时限频；若开启公网开放注册，建议前置轻量化人机校验（如 Cloudflare Turnstile 或简易图形验证码）防脚本刷爆短信余额。
* `POST /api/auth/register`：
  * 入参 `{ target, channel, code, password?, invite_code? }`。
  * 通过环境变量 `REGISTRATION_MODE=invite_only | open` 控制内测门控：10 人内测期开启 `invite_only` 校验邀请码，公测时一键切为 `open`。核验通过后创建用户并签发 JWT。
* `POST /api/auth/login`：支持「邮箱/手机号 + 密码」登录，或「邮箱/手机号 + 6 位验证码」免密一键登录（手机端体验最佳）。
* `POST /api/auth/reset-password`：通过验证码重置密码，彻底解决用户忘密码需人工介入的问题。
* `GET /api/auth/me`：返回用户基础信息、当前 `plan`、`plan_expires_at`、云空间使用进度与本月剩余 AI 次数。

### 2. 整包档案同步（`/api/archive`）
* `GET /api/archive`：返回 `{ version, payload, updated_at }`。
* `PUT /api/archive`：入参 `{ expected_version, payload }`。后端校验 `expected_version == db.version`：一致则写入并 `version + 1`；不一致直接返回 **`409 Conflict`** 及云端最新快照，由前端弹出「保留云端 / 覆盖云端」二选一。

### 3. 媒体存取与解耦（`/api/media/*`）
* **底层抽象 `StorageAdapter`**：定义 `exists(key)`、`put(key, stream)`、`get_response(key)`、`delete(key)` 四个方法。阶段 0 实现 `LocalDiskAdapter`（存宿主机挂载卷）；阶段 1 替换为 `S3PresignedAdapter`（对接 R2/OSS），上层路由零改动。
* `HEAD /api/media/{sha256}`：秒传去重探测（存在返回 `200`，不存在返回 `404`）。
* `POST /api/media/{sha256}`：校验 `storage_used_bytes + size <= storage_quota_bytes` → 落盘并原子更新用量 → 返回元数据。
* `GET /api/media/{sha256}`：校验归属权限 → 返回媒体流并附加 `Cache-Control: public, max-age=31536000, immutable`。

### 4. 内置零摩擦 AI 代理（`/api/agent/organize`）
* `POST /api/agent/organize`：
  * **前置守卫**：校验 JWT → 校验月度 `ai_quota_used < ai_quota_limit` → 分钟级频控（防脚本刷量）→ 校验单次文本长度与图片数量上限。
  * **输入**：用户口述文本 + 极简本地目录上下文（`acts` 列表、`persons` 姓名与别名、`tags`）+ 已压缩小图（≤1600px WebP）或 EXIF 时间/GPS 元数据。
  * **Pydantic 强约束输出**：严格定义响应 Schema，包含 `draft`（标题、日期、地点、`happened / felt / later` 三段叙事）以及 `prompts[]` 动态表单选项卡数组（`act_select`、`person_disambiguate`、`meta_confirm`）。遇到模型输出畸形 JSON 时自动触发 1 次修复重试，兜底不崩溃。
  * **后置记录**：原子递增 `ai_quota_used`，写入 `ai_usage_logs`。

### 5. 兑换码核销（`/api/billing/redeem`）
* `POST /api/billing/redeem`：在数据库事务中校验卡密未使用 → 标记核销 → 延长 `plan_expires_at` 并刷新对应等级的空间与 AI 配额。

---

## 五、 前端双端改造、本地/云端共存与上线防崩清单

### 1. `storage.js` 三轨平级抽象（本地 + 云端无冲突共存）
* 在 `storage.js` 中新增 **`CloudStore`**，与现有 **`BrowserStore`（IndexedDB）**、**`FolderStore`（本地目录）** 完全平级，共用同一套 `model.js` 数据模型与 SHA-256 媒体寻址规则。
* `CloudStore` 对外仅暴露 5 个标准方法：`loadArchive()`、`saveArchive(payload, expectedVersion)`、`hasMedia(sha256)`、`uploadMedia(blob, sha256, mime)`、`getMediaUrl(sha256)`（动态拼接路径，绝不把域名写死在用户数据里）。

### 2. PC 与手机双端「本地存储 + 云端切换 + 导出」工程规则
* **双端本地存储能力边界**：
  * **PC Web 端**：完整保留 `FolderStore`（直接读写本机文件夹）与 `BrowserStore`（IndexedDB）。
  * **手机 Web 端**：因 iOS Safari 不支持目录授权，自动隐藏 `FolderStore` 入口，本地存储统一落入 `BrowserStore`；同时补齐 `navigator.storage.persist()` 持久化申请、`navigator.storage.estimate()` 空间可视化，以及针对 Safari ITP 7 天未访问可能回收缓存的预警与「添加到主屏幕 / 导出备份」引导。
* **本地档案 ↔ 云端档案切换与一键迁移**：
  * 顶栏状态胶囊明确标识当前激活源（「本地档案」或「云端档案」），同一时间仅读写一个激活槽位，避免数据打架。
  * 在 `06 档案` 页提供 **「将当前本地档案上传至云端」** 按钮：免登录试用用户后期注册登录开通云同步时，直接复用 SHA-256 查重与 `CloudStore` 上传接口，将本地 JSON 及云端缺失的媒体一键无缝迁入云端。
* **ZIP 导出双端防坑（防 OOM & 防流量刺客）**：
  * **手机 Web 端防内存闪退**：`portable.js` 整包内存组装 ZIP 在手机端照片过多时极易触发 iOS Safari OOM。设置导出体积预警阈值（如 **150–200 MB**），超出时提示用户“建议在 PC 端导出完整媒体包，或在手机端先导出纯文字 JSON / 按年份分包导出”。
  * **云端模式导出防重复下行流量**：`CloudStore` 在日常浏览时将已加载的 1600px WebP 媒体缓存至本地（Cache Storage / IndexedDB）；用户在云端模式下点击导出 ZIP 时，优先命中本地缓存，仅向云端补拉本地缺失的 `sha256` 文件，大幅降低服务器下行流量成本。

### 3. `agent.js` 切换同源代理与 EXIF 反哺
* 移除 App 内自填 API Key 表单（BYOK），统一请求同源 `POST /api/agent/organize`。
* 纯 Web 阶段无法静默扫相册，前端在用户选图后**纯本地提取照片 EXIF（拍摄时间 + GPS）**一并喂给 Agent，实现“甩图自动填好日期和地点”。

### 4. 手机 Web 端上线 4 大防崩项
1. **切断 26 MB 完整字体**：公网 Web 严禁加载 `LXGWWenKaiScreen.ttf`，仅保留 `LLWenKai-subset.woff2`（1.1 MB）+ 系统字体兜底。
2. **修复 iOS Safari 传图 OOM**：将 `portable.js` 的并发解码改为**串行逐张压缩 + 及时 `bitmap.close()`**，并在真机验证 iPhone 默认 HEIC 格式兼容。
3. **微信内置浏览器引导**：检测 `MicroMessenger` UA 时，在顶部弹出轻提示引导用户切至系统浏览器打开，避免微信 WebView 对下载和手势的限制。
4. **核心壳层与手势**：落地底部 5 槽位导航栏（`时光 | 事件 | ＋ Agent | 人物 | 档案`）、纵向时间线、预览抽屉/灯箱接入 `history.pushState` / `popstate` 响应系统右滑返回、收集箱与编辑页用 `100dvh` + `visualViewport` 适配软键盘顶起。

---

## 六、 收费硬门槛与防刷核对表（Checklist）

在向用户收取第一分钱或开放公网注册前，必须全部打勾：
- [ ] **短信 / 邮件防轰炸限流生效**：`send-code` 接口已开启 60s 冷却、单目标日上限、单 IP 限频，防止恶意脚本刷爆短信费用。
- [ ] **每日异地自动备份已验证**：服务器配置 Cron 定时脚本，每日将 SQLite（通过 `.backup` 安全热备）与本地媒体目录同步至独立对象存储（如 Cloudflare R2 免费 10GB 桶），并亲自演练过一次完整删库还原。
- [ ] **到期不删数据机制**：会员到期仅锁定新增云上传与超额 AI 调用，永久保留在线回看与无损导出完整 ZIP 权限。
- [ ] **防下行流量费刺客**：存储扩容优先选用免下行流量费架构（如 R2）并强制开启浏览器强缓存；严禁承诺“无限空间”，坚决执行配额拦截。
- [ ] **合规节奏清晰**：阶段 1 用兑换码零资质验证付费；月流水起量后再办个体户/公司、走 ICP 备案、迁大陆机房接官方支付。

---

## 七、 人机协作分工（兼顾极速上线与 AI 应用岗求职）

采用 **「Codex 写 90% 工程体力活 + 自己把控 10% 核心架构与 Code Review」** 的模式，既不拖慢上线，又能把汐迹打造成高含金量的面试代表作：

* **放手给 Codex / agy 一把梭（90%）**：FastAPI 基础脚手架、邮箱/手机验证码注册与 JWT 鉴权、SQLAlchemy CRUD、兑换码事务、前端响应式样式与常规页面适配。
* **亲自逐行 Review 与深度掌控（10% 核心面试弹药）**：
  1. **Agent 结构化输出与兜底机制**：亲手打磨 Prompt、Pydantic Schema 校验、JSON 畸形重试与动态表单选项卡协议。
  2. **多模态降本与防刷策略**：亲手调优压图尺寸、视频抽帧数、Token 成本日志审计与接口/短信限流阈值。
  3. **Nginx 生产级调优**：亲手验证 HTTPS 证书续期、SSE `proxy_buffering off` 流式防卡顿与媒体强缓存命中率。
  4. **真实线上排障笔记**：把 10 人内测期间踩到的真实坑（如 iOS Safari 内存溢出、并发保存 `409` 冲突、大模型字段幻觉）记录成“根因分析 + 权衡取舍”案例，直接沉淀为面试项目深挖素材。