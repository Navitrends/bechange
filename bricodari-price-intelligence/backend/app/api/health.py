from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import func, text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import get_current_user
from app.core.scheduler import get_sync_state
from app.models import Competitor, ErpPriceRecord, ImportJob, Product, Supplier, SupplierOffer
from app.models.entities import User
from app.schemas import StatsOut
from app.woo_commerce.client import WooCommerceClient

router = APIRouter()


@router.get("/health")
def health(db: Session = Depends(get_db)):
    settings = get_settings()
    db_ok = False
    db_error = None
    try:
        db.execute(text("SELECT 1"))
        db_ok = True
    except Exception as exc:  # noqa: BLE001
        db_error = str(exc)

    sync = get_sync_state()
    woo_configured = bool(
        settings.woocommerce_consumer_key and settings.woocommerce_consumer_secret
    )

    status = "ok"
    if not db_ok:
        status = "degraded"
    elif sync.get("last_status") == "failed":
        status = "degraded"

    return {
        "status": status,
        "app": settings.app_name,
        "env": settings.app_env,
        "database_ok": db_ok,
        "database_error": db_error,
        "woocommerce_url": settings.woocommerce_url,
        "woocommerce_configured": woo_configured,
        "slack_configured": bool((settings.slack_webhook_url or "").strip()),
        "email_alerts_configured": bool(
            (settings.alert_email_to or "").strip() and (settings.smtp_host or "").strip()
        ),
        "last_sync_status": sync.get("last_status"),
        "last_sync_message": sync.get("last_message"),
        "sync_running": sync.get("running"),
    }


@router.get("/health/woocommerce")
def health_woocommerce(_: Annotated[User, Depends(get_current_user)]):
    settings = get_settings()
    if not (
        settings.woocommerce_consumer_key and settings.woocommerce_consumer_secret
    ):
        return {
            "ok": False,
            "reason": "not_configured",
            "message": "Clés WooCommerce manquantes",
        }
    try:
        result = WooCommerceClient().test_connection()
        return {"ok": True, **result}
    except Exception as exc:  # noqa: BLE001
        from app.core.notify import notify_event

        notify_event(
            "Clés / connexion WooCommerce KO",
            str(exc),
            level="critical",
        )
        return {"ok": False, "reason": "auth_or_network", "message": str(exc)}


@router.get("/stats", response_model=StatsOut)
def stats(
    _: Annotated[User, Depends(get_current_user)],
    db: Session = Depends(get_db),
):
    return StatsOut(
        products=db.query(func.count(Product.id)).scalar() or 0,
        competitors=db.query(func.count(Competitor.id)).scalar() or 0,
        suppliers=db.query(func.count(Supplier.id)).scalar() or 0,
        erp_price_records=db.query(func.count(ErpPriceRecord.id)).scalar() or 0,
        supplier_offers=db.query(func.count(SupplierOffer.id)).scalar() or 0,
        import_jobs=db.query(func.count(ImportJob.id)).scalar() or 0,
    )
