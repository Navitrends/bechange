from pathlib import Path
from typing import Any, Optional

import pandas as pd


def read_table(file_path: Path) -> pd.DataFrame:
    if file_path.suffix.lower() in {".xlsx", ".xls"}:
        return pd.read_excel(file_path)
    return pd.read_csv(file_path)


def suggest_mapping(columns: list[str], aliases: dict[str, list[str]]) -> dict[str, str]:
    mapping: dict[str, str] = {}
    cols = {str(c).strip().lower(): str(c) for c in columns}
    for field, names in aliases.items():
        for alias in names:
            if alias in cols:
                mapping[field] = cols[alias]
                break
    return mapping


def sample_rows(df: pd.DataFrame, limit: int = 5) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for _, row in df.head(limit).iterrows():
        item = {}
        for col in df.columns:
            val = row[col]
            if pd.isna(val):
                item[str(col)] = None
            else:
                item[str(col)] = str(val)
        rows.append(item)
    return rows


def build_preview(
    file_path: Path,
    aliases: dict[str, list[str]],
    required: Optional[list[str]] = None,
) -> dict[str, Any]:
    df = read_table(file_path)
    columns = [str(c) for c in df.columns]
    mapping = suggest_mapping(columns, aliases)
    missing = [f for f in (required or []) if f not in mapping]
    return {
        "filename": file_path.name,
        "rows_total": int(len(df)),
        "columns": columns,
        "suggested_mapping": mapping,
        "missing_required": missing,
        "sample": sample_rows(df),
        "fields": list(aliases.keys()),
    }
