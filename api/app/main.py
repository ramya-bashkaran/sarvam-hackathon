import logging
import time
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from urllib.parse import urlsplit

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response

from app.config import get_settings
from app.db import close_pool, get_pool
from app.deps import ApiError
from app.handlers import HANDLERS
from app.jobs import JobWorker
from app.logging_config import configure_logging
from app.routes import auth, avatar, me

logger = logging.getLogger("readora.api")

SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    configure_logging(settings.log_level)
    logger.info("api starting")
    worker = JobWorker(
        get_pool(),
        HANDLERS,
        poll_interval=settings.job_poll_interval_seconds,
        lock_timeout_seconds=settings.job_lock_timeout_seconds,
    )
    app.state.worker = worker
    try:
        # Picks up jobs left by a restart.
        worker.wake_if_pending()
    except Exception:
        logger.exception("could not check for pending jobs at startup")
    yield
    worker.stop()
    close_pool()
    logger.info("api stopped")


app = FastAPI(title="Readora API", lifespan=lifespan)
app.include_router(auth.router)
app.include_router(me.router)
app.include_router(avatar.router)


@app.exception_handler(ApiError)
async def handle_api_error(request: Request, exc: ApiError) -> JSONResponse:
    return JSONResponse({"error": exc.message}, status_code=exc.status_code)


@app.exception_handler(RequestValidationError)
async def handle_validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    # The default response echoes the submitted values, which can include passwords.
    return JSONResponse({"error": "Invalid request"}, status_code=422)


def _allowed_origin() -> str:
    parts = urlsplit(get_settings().web_base_url)
    return f"{parts.scheme}://{parts.netloc}"


@app.middleware("http")
async def check_origin(request: Request, call_next):  # type: ignore[no-untyped-def]
    """Defence in depth against cross-site requests, on top of SameSite cookies: a
    state-changing request that names an Origin must come from the web app."""
    if request.method not in SAFE_METHODS:
        origin = request.headers.get("origin")
        if origin is not None and origin != _allowed_origin():
            return JSONResponse({"error": "Forbidden"}, status_code=403)
    return await call_next(request)


@app.middleware("http")
async def log_requests(request: Request, call_next):  # type: ignore[no-untyped-def]
    request_id = uuid.uuid4().hex
    started = time.perf_counter()
    try:
        response: Response = await call_next(request)
    except Exception:
        logger.exception(
            "unhandled error",
            extra={"request_id": request_id, "method": request.method, "path": request.url.path},
        )
        return JSONResponse({"error": "Internal server error"}, status_code=500)
    # Only the path is logged: query strings can carry tokens.
    logger.info(
        "request",
        extra={
            "request_id": request_id,
            "method": request.method,
            "path": request.url.path,
            "status": response.status_code,
            "duration_ms": round((time.perf_counter() - started) * 1000, 1),
        },
    )
    response.headers["X-Request-ID"] = request_id
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@app.get("/health")
def health() -> dict[str, str]:
    """Liveness only. Does not touch the database, so host health checks and the
    browser's warm-up call do not wake Neon."""
    return {"status": "ok"}


@app.get("/health/db")
def health_db() -> JSONResponse:
    """Readiness: checks that Postgres answers."""
    try:
        with get_pool().connection() as conn:
            conn.execute("SELECT 1")
    except Exception:
        logger.exception("database health check failed")
        return JSONResponse({"status": "degraded", "database": "unavailable"}, status_code=503)
    return JSONResponse({"status": "ok", "database": "ok"})
