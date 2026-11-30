from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ROOT_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Bricodari Price Intelligence"
    app_env: str = "development"
    secret_key: str = "dev-secret"
    database_url: str = f"sqlite:///{ROOT_DIR / 'bricodari.db'}"
    redis_url: str = "redis://localhost:6379/0"

    woocommerce_url: str = "https://bricodari.tn"
    woocommerce_consumer_key: str = ""
    woocommerce_consumer_secret: str = ""

    # Sync automatique catalogue (heures)
    woo_sync_enabled: bool = True
    woo_sync_interval_hours: int = 6

    # Auth
    access_token_expire_minutes: int = 60 * 12  # 12 h
    auth_admin_email: str = "admin@bricodari.tn"
    auth_admin_password: str = "ChangeMe123!"
    auth_admin_name: str = "Administrateur"

    upload_dir: str = str(ROOT_DIR / "uploads")

    # Monitoring / alertes ops
    slack_webhook_url: str = ""
    alert_email_to: str = ""
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    smtp_use_tls: bool = True


@lru_cache
def get_settings() -> Settings:
    base = Settings()
    # Import local pour éviter cycle au chargement du module
    from app.core.runtime_settings import load_runtime_overrides

    overrides = load_runtime_overrides()
    if not overrides:
        return base
    return base.model_copy(update=overrides)
