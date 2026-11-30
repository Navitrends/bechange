import csv
import io
import json
from pathlib import Path
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_editor
from app.core.scheduler import start_sync_async
from app.imports.competitors.excel_import import import_competitor_file
from app.imports.erp.excel_import import import_erp_file
from app.models import ImportJob
from app.models.entities import User

router = APIRouter()


def _job_dict(j: ImportJob) -> dict:
    has_report = False
    if j.details:
        try:
            details = json.loads(j.details)
            has_report = bool(details.get("errors") or details.get("duplicates"))
        except json.JSONDecodeError:
            has_report = False
    progress = None
    if j.rows_total and j.status == "running":
        progress = round(100 * (j.rows_ok + j.rows_error) / max(j.rows_total, 1), 1)
    elif j.status and j.status.startswith("completed"):
        progress = 100.0
    elif j.status == "failed":
        progress = 100.0
    return {
        "id": j.id,
        "job_type": j.job_type,
        "source_name": j.source_name,
        "status": j.status,
        "rows_total": j.rows_total,
        "rows_ok": j.rows_ok,
        "rows_error": j.rows_error,
        "message": j.message,
        "created_at": j.created_at,
        "started_at": j.started_at,
        "finished_at": j.finished_at,
        "progress_pct": progress,
        "has_report": has_report,
        "can_retry": j.job_type in {"woo", "erp", "competitor"},
    }


@router.get("")
def list_jobs(
    limit: int = Query(50, ge=1, le=200),
    job_type: Optional[str] = None,
    status: Optional[str] = None,
    db: Session = Depends(get_db),
):
    q = db.query(ImportJob)
    if job_type:
        q = q.filter(ImportJob.job_type == job_type)
    if status:
        q = q.filter(ImportJob.status == status)
    rows = q.order_by(ImportJob.id.desc()).limit(limit).all()
    return [_job_dict(j) for j in rows]


@router.get("/{job_id}")
def get_job(job_id: int, db: Session = Depends(get_db)):
    job = db.query(ImportJob).filter(ImportJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job introuvable")
    return _job_dict(job)


@router.get("/{job_id}/report.csv")
def download_job_report(job_id: int, db: Session = Depends(get_db)):
    job = db.query(ImportJob).filter(ImportJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job introuvable")
    report: dict = {}
    if job.details:
        try:
            report = json.loads(job.details)
        except json.JSONDecodeError:
            report = {}

    buffer = io.StringIO()
    writer = csv.writer(buffer, delimiter=";")
    writer.writerow(["type", "row", "sku", "reason"])
    for err in report.get("errors") or []:
        writer.writerow(
            ["erreur", err.get("row", ""), err.get("sku", ""), err.get("reason", "")]
        )
    for dup in report.get("duplicates") or []:
        writer.writerow(
            [
                "doublon",
                dup.get("row", ""),
                dup.get("sku", ""),
                f"premiere ligne {dup.get('first_row', '')}",
            ]
        )
    if job.message and not (report.get("errors") or report.get("duplicates")):
        writer.writerow(["info", "", "", job.message])

    body = buffer.getvalue()
    return StreamingResponse(
        iter([body]),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f"attachment; filename=rapport_job_{job_id}.csv"
        },
    )


@router.post("/{job_id}/retry")
def retry_job(
    job_id: int,
    _: Annotated[User, Depends(require_editor)],
    db: Session = Depends(get_db),
):
    job = db.query(ImportJob).filter(ImportJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job introuvable")

    if job.job_type == "woo":
        result = start_sync_async(trigger="retry")
        if not result.get("accepted"):
            raise HTTPException(status_code=409, detail=result.get("message"))
        return {"accepted": True, "mode": "woo_sync", **result}

    details: dict = {}
    if job.details:
        try:
            details = json.loads(job.details)
        except json.JSONDecodeError:
            details = {}

    source_path = details.get("source_path")
    if not source_path or not Path(source_path).exists():
        # fallback: chercher dans uploads
        raise HTTPException(
            status_code=400,
            detail="Fichier source introuvable — réimporte le fichier",
        )

    mapping = details.get("mapping") or None
    path = Path(source_path)
    if job.job_type == "erp":
        new_job, report = import_erp_file(
            db, path, source_name=job.source_name, column_mapping=mapping
        )
    elif job.job_type == "competitor":
        new_job, report = import_competitor_file(
            db, path, source_name=job.source_name, column_mapping=mapping
        )
    else:
        raise HTTPException(status_code=400, detail="Type de job non relançable")

    return {
        "accepted": True,
        "mode": "reimport",
        "job": _job_dict(new_job),
        "rows_ok": report.get("rows_ok"),
        "rows_error": report.get("rows_error"),
    }
