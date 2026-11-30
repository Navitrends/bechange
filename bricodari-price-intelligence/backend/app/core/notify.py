"""Alertes ops : Slack webhook + email SMTP optionnel."""

from __future__ import annotations

import json
import logging
import smtplib
import urllib.error
import urllib.request
from email.message import EmailMessage
from typing import Any

from app.core.config import get_settings

logger = logging.getLogger(__name__)


def notify_event(title: str, body: str, *, level: str = "warning", extra: dict[str, Any] | None = None) -> dict[str, Any]:
    settings = get_settings()
    payload = {
        "title": title,
        "body": body,
        "level": level,
        "env": settings.app_env,
        "app": settings.app_name,
        **(extra or {}),
    }
    results = {
        "slack": _send_slack(payload),
        "email": _send_email(payload),
    }
    return results


def _send_slack(payload: dict[str, Any]) -> dict[str, Any]:
    settings = get_settings()
    url = (settings.slack_webhook_url or "").strip()
    if not url:
        return {"sent": False, "reason": "not_configured"}

    color = {"critical": "#b91c1c", "warning": "#c2410c", "info": "#0f172a"}.get(
        payload.get("level", "warning"), "#c2410c"
    )
    text = (
        f"*{payload['title']}*\n"
        f"{payload['body']}\n"
        f"_env: {payload.get('env')} · {payload.get('app')}_"
    )
    data = json.dumps(
        {
            "text": payload["title"],
            "attachments": [{"color": color, "text": text, "mrkdwn_in": ["text"]}],
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            return {"sent": True, "status": getattr(resp, "status", 200)}
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        logger.warning("Slack notify failed: %s", exc)
        return {"sent": False, "reason": str(exc)}


def _send_email(payload: dict[str, Any]) -> dict[str, Any]:
    settings = get_settings()
    to_addr = (settings.alert_email_to or "").strip()
    host = (settings.smtp_host or "").strip()
    if not to_addr or not host:
        return {"sent": False, "reason": "not_configured"}

    msg = EmailMessage()
    msg["Subject"] = f"[{settings.app_env}] {payload['title']}"
    msg["From"] = settings.smtp_from or settings.alert_email_to
    msg["To"] = to_addr
    msg.set_content(
        f"{payload['body']}\n\n"
        f"App: {payload.get('app')}\n"
        f"Env: {payload.get('env')}\n"
        f"Level: {payload.get('level')}\n"
    )

    try:
        if settings.smtp_use_tls:
            with smtplib.SMTP(host, settings.smtp_port, timeout=12) as smtp:
                smtp.starttls()
                if settings.smtp_user:
                    smtp.login(settings.smtp_user, settings.smtp_password or "")
                smtp.send_message(msg)
        else:
            with smtplib.SMTP(host, settings.smtp_port, timeout=12) as smtp:
                if settings.smtp_user:
                    smtp.login(settings.smtp_user, settings.smtp_password or "")
                smtp.send_message(msg)
        return {"sent": True}
    except Exception as exc:  # noqa: BLE001
        logger.warning("Email notify failed: %s", exc)
        return {"sent": False, "reason": str(exc)}
