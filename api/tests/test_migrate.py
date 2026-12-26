from pathlib import Path

import psycopg

from app.migrate import apply_migrations


def test_jobs_table_exists_after_migration(test_database_url: str) -> None:
    with psycopg.connect(test_database_url) as conn:
        columns = {
            row[0]
            for row in conn.execute(
                "SELECT column_name FROM information_schema.columns WHERE table_name = 'jobs'"
            )
        }
    assert {"id", "type", "payload", "status", "attempts", "max_attempts", "run_after"} <= columns


def test_migrations_are_applied_once(test_database_url: str) -> None:
    assert apply_migrations(test_database_url) == []


def test_new_migration_file_is_applied(test_database_url: str, tmp_path: Path) -> None:
    (tmp_path / "0001_t.sql").write_text("CREATE TABLE IF NOT EXISTS migrate_probe (id int);")
    # A different directory uses its own filenames, so 0001_t is new.
    assert apply_migrations(test_database_url, tmp_path) == ["0001_t"]
    with psycopg.connect(test_database_url, autocommit=True) as conn:
        conn.execute("DROP TABLE migrate_probe")
        conn.execute("DELETE FROM schema_migrations WHERE version = '0001_t'")
