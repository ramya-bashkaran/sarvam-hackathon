"""Test setup: fake configuration, a disposable PostgreSQL database and a fake Sarvam client.

The suite never reads real secrets and never touches Neon. It needs a local
PostgreSQL install (initdb and pg_ctl on PATH), from which it starts a throwaway
cluster in a temp directory. Alternatively set TEST_DATABASE_ADMIN_URL to a
local server's admin connection string; a database is created and dropped.
"""

import os
import shutil
import socket
import subprocess
import tempfile
import uuid
from collections.abc import Iterator
from urllib.parse import urlsplit

import psycopg
import pytest
from fastapi.testclient import TestClient

# Fake values, set before the app reads its settings (they override any local .env).
os.environ["DATABASE_URL"] = "postgresql://invalid.invalid/none"
os.environ["DATABASE_URL_DIRECT"] = "postgresql://invalid.invalid/none"
os.environ["SARVAM_API_KEY"] = "test-key-not-real"
os.environ["SESSION_SECRET"] = "test-session-secret-0123456789abcdef"

from app.db import make_pool, set_pool
from app.jobs import Pool
from app.migrate import apply_migrations
from tests.fakes import FakeGoogle, FakeSarvamClient

LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1", ""}


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


@pytest.fixture(scope="session")
def admin_url() -> Iterator[str]:
    """Admin connection string of a local PostgreSQL server."""
    configured = os.environ.get("TEST_DATABASE_ADMIN_URL")
    if configured:
        host = urlsplit(configured).hostname or ""
        if host not in LOCAL_HOSTS:
            pytest.exit("TEST_DATABASE_ADMIN_URL must point at a local server", returncode=2)
        yield configured
        return

    if not (shutil.which("initdb") and shutil.which("pg_ctl")):
        pytest.exit(
            "PostgreSQL (initdb, pg_ctl) not found. Install it or set TEST_DATABASE_ADMIN_URL.",
            returncode=2,
        )
    data_dir = tempfile.mkdtemp(prefix="readora-pg-")
    port = _free_port()
    subprocess.run(
        ["initdb", "-D", data_dir, "-U", "postgres", "--auth=trust", "--encoding=UTF8"],
        check=True,
        capture_output=True,
    )
    # Output goes to a log file: a captured pipe would stay open in the server process.
    subprocess.run(
        [
            "pg_ctl",
            "-D",
            data_dir,
            "-w",
            "-l",
            f"{data_dir}/server.log",
            "start",
            "-o",
            f"-h 127.0.0.1 -p {port} -k {data_dir} -c fsync=off",
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        yield f"postgresql://postgres@127.0.0.1:{port}/postgres"
    finally:
        subprocess.run(
            ["pg_ctl", "-D", data_dir, "-m", "immediate", "stop"], check=False, capture_output=True
        )
        shutil.rmtree(data_dir, ignore_errors=True)


@pytest.fixture(scope="session")
def test_database_url(admin_url: str) -> Iterator[str]:
    """A fresh, migrated database that is dropped at the end of the session."""
    name = f"readora_test_{uuid.uuid4().hex[:12]}"
    with psycopg.connect(admin_url, autocommit=True) as admin:
        admin.execute(f'CREATE DATABASE "{name}"')
    parts = urlsplit(admin_url)
    url = parts._replace(path=f"/{name}").geturl()
    apply_migrations(url)
    try:
        yield url
    finally:
        with psycopg.connect(admin_url, autocommit=True) as admin:
            admin.execute(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')


@pytest.fixture
def db_pool(test_database_url: str) -> Iterator[Pool]:
    """A connection pool on the test database with all tables emptied."""
    with psycopg.connect(test_database_url, autocommit=True) as conn:
        conn.execute("TRUNCATE jobs, users RESTART IDENTITY CASCADE")
    pool = make_pool(test_database_url)
    pool.open()
    try:
        yield pool
    finally:
        pool.close()


@pytest.fixture
def fake_sarvam() -> FakeSarvamClient:
    return FakeSarvamClient()


@pytest.fixture
def fake_google() -> FakeGoogle:
    return FakeGoogle()


@pytest.fixture
def api_client(
    test_database_url: str, fake_sarvam: FakeSarvamClient, fake_google: FakeGoogle
) -> Iterator[TestClient]:
    from app.deps import get_chat_client, get_google
    from app.main import app
    from app.routes.avatar import reset_rate_limits

    with psycopg.connect(test_database_url, autocommit=True) as conn:
        conn.execute("TRUNCATE jobs, users RESTART IDENTITY CASCADE")
    reset_rate_limits()
    pool = make_pool(test_database_url)
    pool.open()
    set_pool(pool)
    app.dependency_overrides[get_chat_client] = lambda: fake_sarvam
    app.dependency_overrides[get_google] = lambda: fake_google
    # https, so the Secure session cookie is sent back like a browser would.
    with TestClient(app, base_url="https://testserver") as client:  # closes the pool on shutdown
        yield client
    app.dependency_overrides.clear()
    set_pool(None)
