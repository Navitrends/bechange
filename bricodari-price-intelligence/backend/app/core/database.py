from collections.abc import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings

settings = get_settings()

connect_args = {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {}
engine = create_engine(settings.database_url, connect_args=connect_args)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _ensure_columns() -> None:
    """Ajoute les colonnes manquantes sans migration lourde."""
    from sqlalchemy import inspect, text

    insp = inspect(engine)
    tables = set(insp.get_table_names())
    if "import_jobs" not in tables:
        return
    cols = {c["name"] for c in insp.get_columns("import_jobs")}
    if "details" not in cols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE import_jobs ADD COLUMN details TEXT"))


def init_db() -> None:
    from app import models  # noqa: F401
    from app.core.bootstrap import ensure_admin_user

    Base.metadata.create_all(bind=engine)
    _ensure_columns()
    db = SessionLocal()
    try:
        ensure_admin_user(db)
    finally:
        db.close()
