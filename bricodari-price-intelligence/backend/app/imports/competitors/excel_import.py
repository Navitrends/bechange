import json
from datetime import datetime
from pathlib import Path
from typing import Any, Optional

import pandas as pd
from sqlalchemy.orm import Session

from app.imports.preview import read_table, suggest_mapping
from app.models import (
    Competitor,
    CompetitorPriceObservation,
    CompetitorProduct,
    ImportJob,
    Product,
    ProductMatch,
)

COLUMN_ALIASES = {
    "sku": ["sku", "ugs", "code", "code_sku", "référence", "reference"],
    "name": ["nom", "nom produit", "designation", "désignation", "produit"],
    "competitor": ["concurrent", "competitor", "site"],
    "price": ["prix", "price", "prix concurrent"],
    "currency": ["devise", "currency"],
    "url": ["url", "lien", "link"],
}


def _safe_float(value: Any) -> Optional[float]:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return None
    text = str(value).strip().replace(" ", "").replace(",", ".")
    if not text:
        return None
    try:
        return float(text)
    except ValueError:
        return None


def import_competitor_file(
    db: Session,
    file_path: Path,
    source_name: Optional[str] = None,
    column_mapping: Optional[dict[str, str]] = None,
) -> tuple[ImportJob, dict[str, Any]]:
    job = ImportJob(
        job_type="competitor",
        source_name=source_name or file_path.name,
        status="running",
        started_at=datetime.utcnow(),
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    report: dict[str, Any] = {
        "mapping": {},
        "errors": [],
        "duplicates": [],
        "rows_ok": 0,
        "rows_error": 0,
        "rows_duplicate": 0,
        "source_path": str(file_path),
    }

    try:
        df = read_table(file_path)
        mapping = column_mapping or suggest_mapping(
            [str(c) for c in df.columns], COLUMN_ALIASES
        )
        report["mapping"] = mapping
        required = {"sku", "competitor", "price"}
        if not required.issubset(mapping.keys()):
            raise ValueError(
                f"Il manque SKU, Concurrent ou Prix. Colonnes: {list(df.columns)}"
            )

        seen: set[tuple[str, str]] = set()
        ok = 0
        errors = 0
        duplicates = 0

        for idx, row in df.iterrows():
            row_no = int(idx) + 2
            try:
                sku = str(row[mapping["sku"]]).strip()
                competitor_name = str(row[mapping["competitor"]]).strip()
                price = _safe_float(row[mapping["price"]])
                if not sku or sku in {"nan", "None"} or price is None:
                    errors += 1
                    report["errors"].append(
                        {"row": row_no, "reason": "SKU ou prix manquant"}
                    )
                    continue

                key = (sku, competitor_name)
                if key in seen:
                    duplicates += 1
                    report["duplicates"].append(
                        {"row": row_no, "sku": sku, "competitor": competitor_name}
                    )
                else:
                    seen.add(key)

                name = (
                    str(row[mapping["name"]]).strip()
                    if "name" in mapping
                    else None
                )
                url = str(row[mapping["url"]]).strip() if "url" in mapping else ""
                currency = (
                    str(row[mapping["currency"]]).strip()
                    if "currency" in mapping
                    else "TND"
                )

                competitor = (
                    db.query(Competitor)
                    .filter(Competitor.name == competitor_name)
                    .first()
                )
                if not competitor:
                    competitor = Competitor(
                        name=competitor_name,
                        website_url=url
                        or f"https://{competitor_name.lower().replace(' ', '-')}.tn",
                    )
                    db.add(competitor)
                    db.flush()

                product = db.query(Product).filter(Product.sku == sku).first()

                cp = (
                    db.query(CompetitorProduct)
                    .filter(
                        CompetitorProduct.competitor_id == competitor.id,
                        CompetitorProduct.url == (url or f"manual://{sku}"),
                    )
                    .first()
                )
                if not cp:
                    cp = CompetitorProduct(
                        competitor_id=competitor.id,
                        url=url or f"manual://{sku}",
                        name=name,
                        manufacturer_ref=sku,
                    )
                    db.add(cp)
                    db.flush()

                db.add(
                    CompetitorPriceObservation(
                        competitor_product_id=cp.id,
                        price=price,
                        currency=currency,
                        observed_at=datetime.utcnow(),
                    )
                )

                if product:
                    existing = (
                        db.query(ProductMatch)
                        .filter(
                            ProductMatch.product_id == product.id,
                            ProductMatch.matched_entity_type == "competitor_product",
                            ProductMatch.matched_entity_id == cp.id,
                        )
                        .first()
                    )
                    if not existing:
                        db.add(
                            ProductMatch(
                                product_id=product.id,
                                match_type="competitor",
                                matched_entity_type="competitor_product",
                                matched_entity_id=cp.id,
                                match_method="sku",
                                confidence=1.0,
                                status="validated",
                            )
                        )
                ok += 1
            except Exception as exc:  # noqa: BLE001
                errors += 1
                report["errors"].append({"row": row_no, "reason": str(exc)})

        report["rows_ok"] = ok
        report["rows_error"] = errors
        report["rows_duplicate"] = duplicates
        report["errors"] = report["errors"][:100]
        report["duplicates"] = report["duplicates"][:100]

        job.rows_total = len(df)
        job.rows_ok = ok
        job.rows_error = errors
        job.status = "completed" if errors == 0 else "completed_with_errors"
        job.finished_at = datetime.utcnow()
        job.message = f"OK {ok} · erreurs {errors} · doublons {duplicates}"
        job.details = json.dumps(report, ensure_ascii=False)
        db.commit()
    except Exception as exc:  # noqa: BLE001
        job.status = "failed"
        job.message = str(exc)
        job.finished_at = datetime.utcnow()
        report["errors"].append({"row": 0, "reason": str(exc)})
        job.details = json.dumps(report, ensure_ascii=False)
        db.commit()

    db.refresh(job)
    return job, report
