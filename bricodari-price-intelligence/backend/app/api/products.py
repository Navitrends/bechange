from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models import (
    Competitor,
    CompetitorPriceObservation,
    CompetitorProduct,
    ErpPriceRecord,
    PriceComparison,
    Product,
    ProductMatch,
)
from app.schemas import ProductOut

router = APIRouter()


@router.get("", response_model=list[ProductOut])
def list_products(
    q: Optional[str] = Query(None, description="Recherche nom ou SKU"),
    skip: int = 0,
    limit: int = Query(50, le=200),
    db: Session = Depends(get_db),
):
    query = db.query(Product)
    if q:
        like = f"%{q}%"
        query = query.filter((Product.name.ilike(like)) | (Product.sku.ilike(like)))
    return query.order_by(Product.id.desc()).offset(skip).limit(limit).all()


@router.get("/{product_id}", response_model=ProductOut)
def get_product(product_id: int, db: Session = Depends(get_db)):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Produit introuvable")
    return product


@router.get("/{product_id}/history")
def product_history(product_id: int, db: Session = Depends(get_db)):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Produit introuvable")

    purchase_q = db.query(ErpPriceRecord).filter(ErpPriceRecord.product_id == product_id)
    if product.sku:
        purchase_q = db.query(ErpPriceRecord).filter(
            (ErpPriceRecord.product_id == product_id) | (ErpPriceRecord.sku == product.sku)
        )
    purchases = purchase_q.order_by(ErpPriceRecord.created_at.desc()).limit(30).all()

    matches = (
        db.query(ProductMatch)
        .filter(
            ProductMatch.product_id == product_id,
            ProductMatch.matched_entity_type == "competitor_product",
        )
        .all()
    )
    market = []
    for m in matches:
        cp = db.query(CompetitorProduct).filter(CompetitorProduct.id == m.matched_entity_id).first()
        if not cp:
            continue
        competitor = db.query(Competitor).filter(Competitor.id == cp.competitor_id).first()
        obs = (
            db.query(CompetitorPriceObservation)
            .filter(CompetitorPriceObservation.competitor_product_id == cp.id)
            .order_by(CompetitorPriceObservation.observed_at.desc())
            .limit(10)
            .all()
        )
        for o in obs:
            market.append(
                {
                    "competitor": competitor.name if competitor else "—",
                    "price": o.price,
                    "currency": o.currency,
                    "observed_at": o.observed_at,
                    "url": cp.url,
                }
            )

    comparisons = (
        db.query(PriceComparison)
        .filter(PriceComparison.product_id == product_id)
        .order_by(PriceComparison.computed_at.desc())
        .limit(10)
        .all()
    )

    timeline = []
    for p in purchases:
        timeline.append(
            {
                "kind": "achat",
                "at": p.created_at,
                "label": f"Achat {p.purchase_price} {p.currency}",
                "detail": p.supplier_name or p.source_file,
            }
        )
    for m in market:
        timeline.append(
            {
                "kind": "marche",
                "at": m["observed_at"],
                "label": f"{m['competitor']} · {m['price']} {m['currency']}",
                "detail": m.get("url"),
            }
        )
    for c in comparisons:
        timeline.append(
            {
                "kind": "comparaison",
                "at": c.computed_at,
                "label": f"Alerte {c.alert_level or '—'}",
                "detail": c.recommendation,
            }
        )
    timeline.sort(key=lambda x: x["at"] or "", reverse=True)

    return {
        "product": ProductOut.model_validate(product),
        "purchases": [
            {
                "id": p.id,
                "sku": p.sku,
                "purchase_price": p.purchase_price,
                "supplier_name": p.supplier_name,
                "source_file": p.source_file,
                "created_at": p.created_at,
            }
            for p in purchases
        ],
        "market": market[:30],
        "timeline": timeline[:40],
    }

