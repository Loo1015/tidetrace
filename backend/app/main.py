from fastapi import FastAPI

from app.core.config import settings

app = FastAPI(
    title="Tidetrace API",
    version="0.2.0",
    docs_url="/api/docs" if settings.app_env != "production" else None,
    redoc_url=None,
)


@app.get("/api/health", tags=["system"])
async def health_check() -> dict[str, str]:
    """服务存活探针，供 Docker / Nginx 健康检查使用。"""
    return {
        "status": "ok",
        "service": "tidetrace-api",
        "env": settings.app_env,
        "registration_mode": settings.registration_mode,
    }
