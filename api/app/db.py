"""PostgreSQL access through a small connection pool.

Neon Free scales compute to zero after 5 minutes, so the pool keeps no idle
connections (min_size=0) and closes unused ones quickly.
"""

from psycopg import Connection
from psycopg.rows import DictRow, dict_row
from psycopg_pool import ConnectionPool

from app.config import get_settings

_pool: ConnectionPool[Connection[DictRow]] | None = None


def make_pool(database_url: str) -> ConnectionPool[Connection[DictRow]]:
    return ConnectionPool(
        database_url,
        min_size=0,
        max_size=5,
        max_idle=30,
        timeout=15,
        open=False,
        kwargs={
            "row_factory": dict_row,
            "connect_timeout": 10,
            # Neon's pooler (PgBouncer) runs in transaction mode.
            "prepare_threshold": None,
        },
    )


def get_pool() -> ConnectionPool[Connection[DictRow]]:
    global _pool
    if _pool is None:
        _pool = make_pool(get_settings().database_url.get_secret_value())
        _pool.open()
    return _pool


def set_pool(pool: ConnectionPool[Connection[DictRow]] | None) -> None:
    """Replace the shared pool (used by tests and shutdown)."""
    global _pool
    _pool = pool


def close_pool() -> None:
    global _pool
    if _pool is not None:
        _pool.close()
        _pool = None
