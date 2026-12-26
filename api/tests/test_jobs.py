import time
from collections.abc import Callable
from typing import Any

import psycopg

from app.jobs import JobWorker, Pool, claim_next, enqueue, has_pending, requeue_stale


def wait_until(predicate: Callable[[], bool], timeout: float = 10.0) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if predicate():
            return
        time.sleep(0.02)
    raise AssertionError("condition not met in time")


def job_row(pool: Pool, job_id: int) -> dict[str, Any]:
    with pool.connection() as conn:
        row = conn.execute("SELECT * FROM jobs WHERE id = %s", (job_id,)).fetchone()
    assert row is not None
    return dict(row)


def test_enqueue_and_claim_marks_running(db_pool: Pool) -> None:
    job_id = enqueue(db_pool, "demo", {"a": 1})
    assert has_pending(db_pool)
    job = claim_next(db_pool)
    assert job is not None
    assert job["id"] == job_id
    assert job["payload"] == {"a": 1}
    assert job["attempts"] == 1
    assert claim_next(db_pool) is None
    assert not has_pending(db_pool)


def test_future_jobs_are_not_claimed(db_pool: Pool) -> None:
    enqueue(db_pool, "demo", delay_seconds=60)
    assert claim_next(db_pool) is None
    assert has_pending(db_pool)


def test_skip_locked_gives_each_claimer_a_different_job(
    db_pool: Pool, test_database_url: str
) -> None:
    first = enqueue(db_pool, "demo")
    second = enqueue(db_pool, "demo")
    # Another transaction holds a row lock on the first job.
    with psycopg.connect(test_database_url) as holder:
        holder.execute("SELECT id FROM jobs WHERE id = %s FOR UPDATE", (first,))
        claimed = claim_next(db_pool)
        assert claimed is not None
        assert claimed["id"] == second


def test_worker_runs_job_then_stops_polling(db_pool: Pool) -> None:
    done: list[dict[str, Any]] = []
    worker = JobWorker(db_pool, {"demo": done.append}, poll_interval=0.05)
    assert not worker.running  # nothing polls before a job exists
    job_id = enqueue(db_pool, "demo", {"x": 2})
    worker.wake()
    wait_until(lambda: job_row(db_pool, job_id)["status"] == "completed")
    wait_until(lambda: not worker.running)  # queue empty, polling has stopped
    assert done == [{"x": 2}]
    worker.stop()


def test_worker_restarts_for_a_later_job(db_pool: Pool) -> None:
    done: list[dict[str, Any]] = []
    worker = JobWorker(db_pool, {"demo": done.append}, poll_interval=0.05)
    enqueue(db_pool, "demo", {"n": 1})
    worker.wake()
    wait_until(lambda: not worker.running and len(done) == 1)
    enqueue(db_pool, "demo", {"n": 2})
    worker.wake()
    wait_until(lambda: len(done) == 2)
    worker.stop()


def test_failed_job_is_retried_with_backoff_then_succeeds(db_pool: Pool) -> None:
    attempts: list[int] = []

    def flaky(_payload: dict[str, Any]) -> None:
        attempts.append(1)
        if len(attempts) == 1:
            raise RuntimeError("boom with secret=abc")

    worker = JobWorker(db_pool, {"demo": flaky}, poll_interval=0.05)
    job_id = enqueue(db_pool, "demo", max_attempts=3)
    worker.wake()
    wait_until(lambda: job_row(db_pool, job_id)["last_error"] == "RuntimeError")
    row = job_row(db_pool, job_id)
    assert row["status"] == "pending"
    assert row["attempts"] == 1
    assert "secret" not in row["last_error"]  # only the exception type is stored
    assert worker.running  # still waiting for the retry to become due
    with db_pool.connection() as conn:
        conn.execute("UPDATE jobs SET run_after = now() WHERE id = %s", (job_id,))
    wait_until(lambda: job_row(db_pool, job_id)["status"] == "completed")
    assert job_row(db_pool, job_id)["attempts"] == 2
    worker.stop()


def test_job_fails_permanently_after_max_attempts(db_pool: Pool) -> None:
    def always_fails(_payload: dict[str, Any]) -> None:
        raise ValueError("nope")

    worker = JobWorker(db_pool, {"demo": always_fails}, poll_interval=0.05)
    job_id = enqueue(db_pool, "demo", max_attempts=1)
    worker.wake()
    wait_until(lambda: job_row(db_pool, job_id)["status"] == "failed")
    assert job_row(db_pool, job_id)["last_error"] == "ValueError"
    wait_until(lambda: not worker.running)
    worker.stop()


def test_unknown_job_type_fails_without_retry(db_pool: Pool) -> None:
    worker = JobWorker(db_pool, {}, poll_interval=0.05)
    job_id = enqueue(db_pool, "mystery")
    worker.wake()
    wait_until(lambda: job_row(db_pool, job_id)["status"] == "failed")
    assert job_row(db_pool, job_id)["last_error"] == "NoHandler"
    worker.stop()


def test_stale_running_jobs_are_requeued_or_failed(db_pool: Pool) -> None:
    retryable = enqueue(db_pool, "demo", max_attempts=3)
    exhausted = enqueue(db_pool, "demo", max_attempts=1)
    fresh = enqueue(db_pool, "demo")
    with db_pool.connection() as conn:
        conn.execute(
            "UPDATE jobs SET status = 'running', attempts = 1, "
            "locked_at = now() - interval '1 hour' WHERE id IN (%s, %s)",
            (retryable, exhausted),
        )
        conn.execute(
            "UPDATE jobs SET status = 'running', attempts = 1, locked_at = now() WHERE id = %s",
            (fresh,),
        )
    requeue_stale(db_pool, lock_timeout_seconds=900)
    assert job_row(db_pool, retryable)["status"] == "pending"
    assert job_row(db_pool, exhausted)["status"] == "failed"
    assert job_row(db_pool, fresh)["status"] == "running"


def test_wake_if_pending_picks_up_jobs_left_by_a_restart(db_pool: Pool) -> None:
    done: list[dict[str, Any]] = []
    job_id = enqueue(db_pool, "demo", {"left": True})
    worker = JobWorker(db_pool, {"demo": done.append}, poll_interval=0.05)
    worker.wake_if_pending()
    wait_until(lambda: job_row(db_pool, job_id)["status"] == "completed")
    worker.stop()


def test_wake_if_pending_does_nothing_when_queue_is_empty(db_pool: Pool) -> None:
    worker = JobWorker(db_pool, {}, poll_interval=0.05)
    worker.wake_if_pending()
    assert not worker.running
