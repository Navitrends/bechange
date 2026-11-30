from typing import Annotated, Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.core.deps import get_current_user, require_admin
from app.core.runtime_settings import public_platform_settings, save_runtime_overrides
from app.core.scheduler import update_schedule
from app.models.entities import User

router = APIRouter()


class PlatformSettingsUpdate(BaseModel):
    woocommerce_url: Optional[str] = None
    woocommerce_consumer_key: Optional[str] = None
    woocommerce_consumer_secret: Optional[str] = None
    woo_sync_enabled: Optional[bool] = None
    woo_sync_interval_hours: Optional[int] = Field(default=None, ge=1, le=168)
    slack_webhook_url: Optional[str] = None
    alert_email_to: Optional[str] = None


@router.get("/platform")
def get_platform_settings(_: Annotated[User, Depends(get_current_user)]):
    return public_platform_settings()


@router.put("/platform")
def update_platform_settings(
    payload: PlatformSettingsUpdate,
    _: Annotated[User, Depends(require_admin)],
):
    data = payload.model_dump(exclude_unset=True)
    # Ne pas écraser les secrets si champ vide / omis
    if data.get("woocommerce_consumer_key") in (None, ""):
        data.pop("woocommerce_consumer_key", None)
    if data.get("woocommerce_consumer_secret") in (None, ""):
        data.pop("woocommerce_consumer_secret", None)
    if data.get("woocommerce_url") is not None:
        data["woocommerce_url"] = str(data["woocommerce_url"]).rstrip("/")

    save_runtime_overrides(data)

    # Resync planning si demandé
    if "woo_sync_enabled" in data or "woo_sync_interval_hours" in data:
        current = public_platform_settings()
        update_schedule(
            enabled=current["woo_sync_enabled"],
            interval_hours=current["woo_sync_interval_hours"],
        )

    return public_platform_settings()


@router.post("/platform/test-alert")
def test_alert(_: Annotated[User, Depends(require_admin)]):
    from app.core.notify import notify_event

    return notify_event(
        "Test alerte Bricodari",
        "Notification de test depuis Settings.",
        level="info",
    )
