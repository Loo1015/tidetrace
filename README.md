# 汐迹 · Tidetrace — 人生记录本

> 本地优先、永不锁死记忆的个人人生时间线与长期记忆底座（内部工程代号：`Lifeline`）。

## 仓库结构（Monorepo）

```text
tidetrace/
├── frontend/          # 纯原生 JS + CSS 双端 Web 前端（零构建、严格 CSP、兼容离线启动）
├── backend/           # FastAPI 后端（鉴权、乐观锁与原子追加同步、SHA-256 媒体、多模型 Agent 路由）
├── deploy/            # Nginx 生产配置模板与运维脚本
├── docs/              # 架构文档、移动端与双 Agent 规格书
├── scripts/           # 前端安全/CSP/语法自动化校验脚本
├── docker-compose.yml # 前后端 + Nginx 一键容器编排
└── .env.example       # 环境变量配置模板
```

## 快速开始

### 1. 前端纯本地预览（零依赖）
直接运行 `frontend/启动 汐迹.bat`（Windows）或 `frontend/启动 汐迹.command`（macOS），或执行前端质量门禁校验：

```bash
node scripts/verify-frontend.cjs
```

### 2. 后端本地开发（Python 3.12+）

```bash
cp .env.example .env
cd backend
# 推荐使用 uv（也可用 python -m venv .venv && pip install -e ".[dev]"）
uv sync
uv run uvicorn app.main:app --reload --port 8000
```

健康检查：`GET http://127.0.0.1:8000/api/health`

### 3. Docker Compose 一键启动（生产 / 联调）

```bash
cp .env.example .env
docker compose up -d --build
```

## 核心文档

* [移动端前端与双 Agent 记录架构定型方案（v0.2.0）](docs/MOBILE_AND_AGENT_SPEC.md)
* [Web 双端上线与云端架构定型方案（v1.3）](docs/ARCHITECTURE_v1.3.md)
