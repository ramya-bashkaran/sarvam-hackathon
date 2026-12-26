"""Postgres-backed job queue.

Jobs live in the ``jobs`` table and are claimed with FOR UPDATE SKIP LOCKED, so
they survive API restarts and several workers never take the same job.

Neon Free scales compute to zero when idle. The worker therefore polls only
while work is pending: ``JobWorker.wake()`` starts a thread, and the thread
exits as soon as no pending job is left. Nothing polls the database otherwise.
"""

import json
import logging
import threading
from collections.abc import Callable
from typing import Any

from psycopg import Connection
from psycopg.rows import DictRow
from psycopg_pool import ConnectionPool

logger = logging.getLogger("readora.jobs")

Pool = ConnectionPool[Connection[DictRow]]
Handler = Callable[[dict[str, Any]], None]

_BACKOFF_BASE_SECONDS = 5
_BACKOFF_MAX_SECONDS = 300


def enqueue(
    pool: Pool,
    job_type: str,
    payload: dict[str, Any] | None = None,
    *,
    max_attempts: int = 3,
    delay_seconds: float = 0,
) -> int:
    """Insert a pending job and return its id. Call JobWorker.wake() afterwards."""
    with pool.connection() as conn:
        row = conn.execute(
            "INSERT INTO jobs (type, payload, max_attempts, run_after) "
            "VALUES (%s, %s::jsonb, %s, now() + make_interval(secs => %s)) RETURNING id",
            (job_type, json.dumps(payload or {}), max_attempts, delay_seconds),
        ).fetchone()
    assert row is not None
    return int(row["id"])


def has_pending(pool: Pool) -> bool:
    with pool.connection() as conn:
        row = conn.execute(
            "SELECT EXISTS (SELECT 1 FROM jobs WHERE status = 'pending') AS pending"
        ).fetchone()
    return bool(row and row["pending"])


def requeue_stale(pool: Pool, lock_timeout_seconds: int) -> None:
    """Recover jobs left 'running' by a crashed or restarted process."""
    with pool.connection() as conn:
        conn.execute(
            "UPDATE jobs SET status = 'failed', locked_at = NULL, updated_at = now(), "
            "last_error = 'LockTimeout' "
            "WHERE status = 'running' AND attempts >= max_attempts "
            "AND locked_at < now() - make_interval(secs => %s)",
            (lock_timeout_seconds,),
        )
        conn.execute(
            "UPDATE jobs SET status = 'pending', locked_at = NULL, updated_at = now() "
            "WHERE status = 'running' "
            "AND locked_at < now() - make_interval(secs => %s)",
            (lock_timeout_seconds,),
        )


def claim_next(pool: Pool) -> dict[str, Any] | None:
    """Atomically claim the oldest due pending job, or return None."""
    with pool.connection() as conn:
        row = conn.execute(
            "UPDATE jobs SET status = 'running', attempts = attempts + 1, "
            "locked_at = now(), updated_at = now() "
            "WHERE id = ("
            "  SELECT id FROM jobs WHERE status = 'pending' AND run_after <= now() "
            "  ORDER BY run_after, id FOR UPDATE SKIP LOCKED LIMIT 1"
            ") RETURNING id, type, payload, attempts, max_attempts"
        ).fetchone()
    return dict(row) if row else None


def _complete(pool: Pool, job_id: int) -> None:
    with pool.connection() as conn:
        conn.execute(
            "UPDATE jobs SET status = 'completed', locked_at = NULL, last_error = NULL, "
            "updated_at = now() WHERE id = %s",
            (job_id,),
        )


def _fail(pool: Pool, job: dict[str, Any], error_name: str, *, retry: bool) -> None:
    """Retry with backoff while attempts remain, otherwise mark the job failed."""
    if retry and job["attempts"] < job["max_attempts"]:
        delay = min(_BACKOFF_BASE_SECONDS * 2 ** (job["attempts"] - 1), _BACKOFF_MAX_SECONDS)
        sql = (
            "UPDATE jobs SET status = 'pending', locked_at = NULL, last_error = %s, "
            "run_after = now() + make_interval(secs => %s), updated_at = now() WHERE id = %s"
        )
        params: tuple[Any, ...] = (error_name, delay, job["id"])
    else:
        sql = (
            "UPDATE jobs SET status = 'failed', locked_at = NULL, last_error = %s, "
            "updated_at = now() WHERE id = %s"
        )
        params = (error_name, job["id"])
    with pool.connection() as conn:
        conn.execute(sql, params)


class JobWorker:
    def __init__(
        self,
        pool: Pool,
        handlers: dict[str, Handler] | None = None,
        *,
        poll_interval: float = 2.0,
        lock_timeout_seconds: int = 900,
    ) -> None:
        self._pool = pool
        self._handlers: dict[str, Handler] = dict(handlers or {})
        self._poll_interval = poll_interval
        self._lock_timeout = lock_timeout_seconds
        self._lock = threading.Lock()
        self._thread: threading.Thread | None = None
        self._stop = threading.Event()

    def register(self, job_type: str, handler: Handler) -> None:
        self._handlers[job_type] = handler

    def wake(self) -> None:
        """Start the polling thread if it is not already running."""
        with self._lock:
            if self._thread is None and not self._stop.is_set():
                self._thread = threading.Thread(target=self._run, name="job-worker", daemon=True)
                self._thread.start()

    def wake_if_pending(self) -> None:
        """Used at startup so jobs left by a restart are picked up."""
        requeue_stale(self._pool, self._lock_timeout)
        if has_pending(self._pool):
            self.wake()

    def stop(self) -> None:
        self._stop.set()
        thread = self._thread
        if thread is not None:
            thread.join(timeout=10)

    @property
    def running(self) -> bool:
        with self._lock:
            return self._thread is not None

    def _run(self) -> None:
        try:
            while not self._stop.is_set():
                requeue_stale(self._pool, self._lock_timeout)
                job = claim_next(self._pool)
                if job is not None:
                    self._process(job)
                    continue
                # Nothing due. Exit unless a job is still waiting (for example a
                # retry that is not yet due). The check and the thread reset share
                # the lock with wake(), so a job enqueued meanwhile is not missed.
                with self._lock:
                    if not has_pending(self._pool):
                        self._thread = None
                        return
                self._stop.wait(self._poll_interval)
        except Exception:
            logger.exception("job worker crashed")
        with self._lock:
            self._thread = None

    def _process(self, job: dict[str, Any]) -> None:
        handler = self._handlers.get(job["type"])
        if handler is None:
            logger.error(
                "no handler for job type", extra={"job_id": job["id"], "type": job["type"]}
            )
            _fail(self._pool, job, "NoHandler", retry=False)
            return
        try:
            handler(job["payload"])
        except Exception as err:
            logger.exception(
                "job failed",
                extra={"job_id": job["id"], "type": job["type"], "attempt": job["attempts"]},
            )
            _fail(self._pool, job, type(err).__name__, retry=True)
        else:
            _complete(self._pool, job["id"])
            logger.info("job completed", extra={"job_id": job["id"], "type": job["type"]})
