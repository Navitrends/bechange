import json
from datetime import datetime
from pathlib import Path
from typing import Any, Optional

import pandas as pd
from sqlalchemy.orm import Session

from app.imports.preview import read_table, suggest_mapping
from app.models import ErpPriceRecord, ImportJob, Product

COLUMN_ALIASES = {
    "sku": ["sku", "ugs", "code", "code article", "référence", "reference", "ref"],
    "designation": ["designation", "désignation", "libelle", "libellé", "nom", "produit", "article"],
    "brand": ["brand", "marque"],
    "manufacturer_ref": ["ref fabricant", "référence fabricant", "manufacturer", "ref_fab"],
    "ean": ["ean", "code-barres", "barcode", "gtin"],
    "purchase_price": ["prix", "prix achat", "prix d'achat", "purchase_price", "pa", "cout", "coût"],
    "currency": ["devise", "currency"],
    "unit": ["unité", "unite", "unit"],
    "supplier_name": ["fournisseur", "supplier"],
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


def _cell(row: pd.Series, mapping: dict[str, str], field: str) -> Any:
    col = mapping.get(field)
    if not col:
        return None
    return row[col]


def import_erp_file(
    db: Session,
    file_path: Path,
    source_name: Optional[str] = None,
    column_mapping: Optional[dict[str, str]] = None,
) -> tuple[ImportJob, dict[str, Any]]:
    job = ImportJob(
        job_type="erp",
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

        if "purchase_price" not in mapping and "sku" not in mapping:
            raise ValueError(
                f"Colonnes SKU / prix introuvables. Colonnes: {list(df.columns)}"
            )

        seen_sku: dict[str, int] = {}
        ok = 0
        errors = 0
        duplicates = 0

        for idx, row in df.iterrows():
            row_no = int(idx) + 2
            try:
                raw_sku = _cell(row, mapping, "sku")
                sku = str(raw_sku).strip() if raw_sku is not None and not pd.isna(raw_sku) else None
                if sku in {"", "nan", "None"}:
                    sku = None

                designation_raw = _cell(row, mapping, "designation")
                designation = (
                    str(designation_raw).strip()
                    if designation_raw is not None and not pd.isna(designation_raw)
                    else None
                )
                if designation in {"nan", "None"}:
                    designation = None

                purchase_price = _safe_float(_cell(row, mapping, "purchase_price"))
                if purchase_price is None and not sku:
                    errors += 1
                    report["errors"].append(
                        {"row": row_no, "reason": "SKU et prix manquants"}
                    )
                    continue

                if sku:
                    if sku in seen_sku:
                        duplicates += 1
                        report["duplicates"].append(
                            {
                                "row": row_no,
                                "sku": sku,
                                "first_row": seen_sku[sku],
                            }
                        )
                    else:
                        seen_sku[sku] = row_no

                product_id = None
                if sku:
                    product = db.query(Product).filter(Product.sku == sku).first()
                    if product:
                        product_id = product.id

                def _str_field(field: str) -> Optional[str]:
                    val = _cell(row, mapping, field)
                    if val is None or (isinstance(val, float) and pd.isna(val)):
                        return None
                    text = str(val).strip()
                    return text if text and text not in {"nan", "None"} else None

                record = ErpPriceRecord(
                    product_id=product_id,
                    sku=sku,
                    designation=designation,
                    brand=_str_field("brand"),
                    manufacturer_ref=_str_field("manufacturer_ref"),
                    ean=_str_field("ean"),
                    purchase_price=purchase_price,
                    currency=_str_field("currency") or "TND",
                    unit=_str_field("unit"),
                    supplier_name=_str_field("supplier_name"),
                    source_file=file_path.name,
                    import_job_id=job.id,
                )
                db.add(record)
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
        job.message = f"OK {ok} · erreurs {errors} · doublons SKU {duplicates}"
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
