from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """全局配置，自动从仓库根目录 .env 加载（敏感密钥绝不硬编码）。"""

    model_config = SettingsConfigDict(
        env_file=("../.env", ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"
    app_host: str = "0.0.0.0"
    app_port: int = 8000
    secret_key: str = "dev-only-change-me"

    database_url: str = "sqlite+aiosqlite:///./data/tidetrace.db"
    storage_backend: str = "local"
    local_media_dir: str = "./data/media"
    trash_retention_days: int = 30

    registration_mode: str = "invite_only"
    enable_email_auth: bool = True
    enable_sms_auth: bool = False

    # 多模型四岗路由配置占位（阶段 B 按需实例化 ModelRouter）
    asr_base_url: str = ""
    asr_api_key: str = ""
    asr_model: str = ""

    router_base_url: str = ""
    router_api_key: str = ""
    router_model: str = ""
    vision_model: str = ""

    companion_base_url: str = ""
    companion_api_key: str = ""
    companion_model: str = ""

    writer_base_url: str = ""
    writer_api_key: str = ""
    writer_model: str = ""


settings = Settings()
