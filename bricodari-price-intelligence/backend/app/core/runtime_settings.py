"""Overrides plateforme (JSON) — prioritaire sur le .env pour WooCommerce / sync."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from app.core.config import ROOT_DIR, get_settings

RUNTIME_PATH = ROOT_DIR / "data" / "platform_settings.json"

ALLOWED_KEYS = {
    "woocommerce_url",
    "woocommerce_consumer_key",
    "woocommerce_consumer_secret",
    "woo_sync_enabled",
    "woo_sync_interval_hours",
    "slack_webhook_url",
    "alert_email_to",
}


def _read_file() -> dict[str, Any]:
    if not RUNTIME_PATH.exists():
        return {}
    try:
        data = json.loads(RUNTIME_PATH.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def load_runtime_overrides() -> dict[str, Any]:
    raw = _read_file()
    out: dict[str, Any] = {}
    for key, value in raw.items():
        if key not in ALLOWED_KEYS or value is None:
            continue
        if key == "woo_sync_interval_hours":
            try:
                out[key] = max(1, min(168, int(value)))
            except (TypeError, ValueError):
                continue
        elif key == "woo_sync_enabled":
            out[key] = bool(value)
        else:
            out[key] = str(value).strip()
    return out


def save_runtime_overrides(patch: dict[str, Any]) -> dict[str, Any]:
    current = _read_file()
    for key, value in patch.items():
        if key not in ALLOWED_KEYS:
            continue
        if value is None:
            continue
        if isinstance(value, str) and value.strip() == "":
            # garder la valeur existante (ex. secret non renvoyé)
            continue
        if key == "woo_sync_interval_hours":
            current[key] = max(1, min(168, int(value)))
        elif key == "woo_sync_enabled":
            current[key] = bool(value)
        else:
            current[key] = str(value).strip()

    RUNTIME_PATH.parent.mkdir(parents=True, exist_ok=True)
    RUNTIME_PATH.write_text(
        json.dumps(current, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    get_settings.cache_clear()
    return load_runtime_overrides()


def mask_secret(value: str | None) -> str:
    if not value:
        return ""
    if len(value) <= 8:
        return "••••••••"
    return f"{value[:4]}…{value[-4:]}"


def public_platform_settings() -> dict[str, Any]:
    settings = get_settings()
    return {
        "app_env": settings.app_env,
        "woocommerce_url": settings.woocommerce_url or "",
        "woocommerce_consumer_key_set": bool(settings.woocommerce_consumer_key),
        "woocommerce_consumer_secret_set": bool(settings.woocommerce_consumer_secret),
        "woocommerce_consumer_key_masked": mask_secret(settings.woocommerce_consumer_key),
        "woocommerce_consumer_secret_masked": mask_secret(
            settings.woocommerce_consumer_secret
        ),
        "woo_sync_enabled": bool(settings.woo_sync_enabled),
        "woo_sync_interval_hours": int(settings.woo_sync_interval_hours),
        "woocommerce_configured": bool(
            settings.woocommerce_consumer_key and settings.woocommerce_consumer_secret
        ),
        "slack_webhook_url": settings.slack_webhook_url or "",
        "slack_configured": bool((settings.slack_webhook_url or "").strip()),
        "alert_email_to": settings.alert_email_to or "",
        "email_alerts_configured": bool(
            (settings.alert_email_to or "").strip() and (settings.smtp_host or "").strip()
        ),
    }
