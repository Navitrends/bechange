import json
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.imports.erp.excel_import import COLUMN_ALIASES, import_erp_file
from app.imports.preview import build_preview
from app.models import ImportJob
from app.schemas import ImportJobOut

router = APIRouter()


class ImportReportOut(BaseModel):
    job: ImportJobOut
    mapping: dict = {}
    rows_ok: int = 0
    rows_error: int = 0
    rows_duplicate: int = 0
    errors: list[dict] = []
    duplicates: list[dict] = []


def _save_upload(file: UploadFile, prefix: str) -> Path:
    settings = get_settings()
    upload_dir = Path(settings.upload_dir)
    upload_dir.mkdir(parents=True, exist_ok=True)
    suffix = Path(file.filename or "import.csv").suffix.lower()
    if suffix not in {".csv", ".xlsx", ".xls"}:
        raise HTTPException(status_code=400, detail="Formats acceptés: CSV, XLSX, XLS")
    return upload_dir / f"{prefix}_{file.filename}"


@router.post("/preview")
async def preview_erp_file(file: UploadFile = File(...)):
    dest = _save_upload(file, "preview_erp")
    content = await file.read()
    dest.write_bytes(content)
    return build_preview(
        dest,
        COLUMN_ALIASES,
        required=["sku", "purchase_price"],
    )


@router.post("/upload", response_model=ImportReportOut)
async def upload_erp_file(
    file: UploadFile = File(...),
    mapping_json: Optional[str] = Form(None),
    db: Session = Depends(get_db),
):
    dest = _save_upload(file, "erp")
    content = await file.read()
    dest.write_bytes(content)

    mapping = None
    if mapping_json:
        try:
            mapping = json.loads(mapping_json)
        except json.JSONDecodeError as exc:
            raise HTTPException(status_code=400, detail="mapping_json invalide") from exc

    job, report = import_erp_file(
        db, dest, source_name=file.filename, column_mapping=mapping
    )
    return ImportReportOut(
        job=ImportJobOut.model_validate(job),
        mapping=report.get("mapping") or {},
        rows_ok=report.get("rows_ok") or job.rows_ok,
        rows_error=report.get("rows_error") or job.rows_error,
        rows_duplicate=report.get("rows_duplicate") or 0,
        errors=report.get("errors") or [],
        duplicates=report.get("duplicates") or [],
    )


@router.get("/jobs", response_model=list[ImportJobOut])
def list_import_jobs(db: Session = Depends(get_db)):
    return (
        db.query(ImportJob)
        .filter(ImportJob.job_type == "erp")
        .order_by(ImportJob.id.desc())
        .limit(50)
        .all()
    )


@router.get("/jobs/{job_id}/report.csv")
def download_erp_report(job_id: int, db: Session = Depends(get_db)):
    job = db.query(ImportJob).filter(ImportJob.id == job_id, ImportJob.job_type == "erp").first()
    if not job:
        raise HTTPException(status_code=404, detail="Import introuvable")
    report = {}
    if job.details:
        try:
            report = json.loads(job.details)
        except json.JSONDecodeError:
            report = {}
    lines = ["type,row,sku,reason"]
    for err in report.get("errors") or []:
        reason = (err.get("reason") or "").replace('"', "")
        lines.append(f"erreur,{err.get('row','')},{err.get('sku','')},\"{reason}\"")
    for dup in report.get("duplicates") or []:
        first = dup.get("first_row", "")
        lines.append(
            f"doublon,{dup.get('row','')},{dup.get('sku','')},premiere ligne {first}"
        )
    body = "\n".join(lines) + "\n"
    return StreamingResponse(
        iter([body]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=rapport_import_{job_id}.csv"},
    )
