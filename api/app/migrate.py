"""Plain SQL migrations.

Files in api/migrations are applied in filename order, each in its own
transaction. Applied versions are recorded in schema_migrations. A Postgres
advisory lock stops two processes migrating at once.

Run with:  uv run python -m app.migrate
"""

import logging
from pathlib import Path

import psycopg

from app.config import get_settings
from app.logging_config import configure_logging

MIGRATIONS_DIR = Path(__file__).resolve().parent.parent / "migrations"
_ADVISORY_LOCK_KEY = 727_001

logger = logging.getLogger("readora.migrate")


def apply_migrations(database_url: str, migrations_dir: Path = MIGRATIONS_DIR) -> list[str]:
    """Apply pending migrations and return the versions that were applied."""
    applied_now: list[str] = []
    with psycopg.connect(database_url, autocommit=True, connect_timeout=10) as conn:
        conn.execute("SELECT pg_advisory_lock(%s)", (_ADVISORY_LOCK_KEY,))
        try:
            conn.execute(
                "CREATE TABLE IF NOT EXISTS schema_migrations ("
                "version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"
            )
            done = {row[0] for row in conn.execute("SELECT version FROM schema_migrations")}
            for path in sorted(migrations_dir.glob("*.sql")):
                if path.stem in done:
                    continue
                with conn.transaction():
                    conn.execute(path.read_text(encoding="utf-8"))  # type: ignore[arg-type]
                    conn.execute(
                        "INSERT INTO schema_migrations (version) VALUES (%s)", (path.stem,)
                    )
                applied_now.append(path.stem)
                logger.info("migration applied", extra={"version": path.stem})
        finally:
            conn.execute("SELECT pg_advisory_unlock(%s)", (_ADVISORY_LOCK_KEY,))
    return applied_now


def main() -> None:
    settings = get_settings()
    configure_logging(settings.log_level)
    applied = apply_migrations(settings.migration_database_url)
    logger.info("migrations complete", extra={"applied_count": len(applied)})


if __name__ == "__main__":
    main()
