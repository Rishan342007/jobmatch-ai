"""Accounts: email + password, salted PBKDF2 hashes, SQLite only.

Standard library only - hashlib.pbkdf2_hmac, os.urandom, sqlite3, uuid. No new
dependency, no service, no plaintext password on disk. The session itself lives
in Streamlit's session state; this module only proves who the visitor is.
"""

from __future__ import annotations

import hashlib
import os
import re
import secrets
import sqlite3
import uuid
from datetime import datetime

from . import store

ITERATIONS = 200_000
EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$")
MIN_PASSWORD = 6


def _db_path():
    store.BASE.mkdir(parents=True, exist_ok=True)
    return store.BASE / "auth.db"


def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(_db_path())
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with _connect() as conn:
        conn.execute(
            """CREATE TABLE IF NOT EXISTS users (
                   id TEXT PRIMARY KEY,
                   email TEXT UNIQUE NOT NULL,
                   name TEXT,
                   pw_hash TEXT NOT NULL,
                   salt TEXT NOT NULL,
                   iterations INTEGER NOT NULL,
                   created_at TEXT
               )"""
        )


def init_sessions() -> None:
    with _connect() as conn:
        conn.execute(
            """CREATE TABLE IF NOT EXISTS sessions (
                   token TEXT PRIMARY KEY,
                   user_id TEXT NOT NULL,
                   created_at TEXT
               )"""
        )


def create_session(uid: str) -> str:
    """Remember a login across a page refresh with a random token in the URL."""
    init_db()
    init_sessions()
    token = secrets.token_hex(16)
    with _connect() as conn:
        conn.execute("INSERT INTO sessions (token, user_id, created_at) VALUES (?,?,?)",
                     (token, uid, datetime.now().isoformat(timespec="seconds")))
    return token


def user_for_token(token: str) -> str | None:
    if not token:
        return None
    init_db()
    init_sessions()
    with _connect() as conn:
        row = conn.execute("SELECT user_id FROM sessions WHERE token=?", (token,)).fetchone()
    return row["user_id"] if row else None


def drop_session(token: str) -> None:
    if not token:
        return
    init_sessions()
    with _connect() as conn:
        conn.execute("DELETE FROM sessions WHERE token=?", (token,))


def _hash(password: str, salt: str, iterations: int = ITERATIONS) -> str:
    return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"),
                               bytes.fromhex(salt), iterations).hex()


def _normalise(email: str) -> str:
    return (email or "").strip().lower()


def signup(email: str, password: str, confirm: str, name: str) -> tuple[bool, str, str | None]:
    """Create an account. Returns (ok, message_key, user_id)."""
    init_db()
    email = _normalise(email)
    name = (name or "").strip()
    if not EMAIL_RE.match(email):
        return False, "err_email", None
    if not name:
        return False, "err_name", None
    if len(password or "") < MIN_PASSWORD:
        return False, "err_password_short", None
    if password != confirm:
        return False, "err_password_match", None
    with _connect() as conn:
        if conn.execute("SELECT 1 FROM users WHERE email=?", (email,)).fetchone():
            return False, "err_email_taken", None
        uid = "u" + uuid.uuid4().hex[:12]
        salt = os.urandom(16).hex()
        conn.execute(
            "INSERT INTO users (id, email, name, pw_hash, salt, iterations, created_at)"
            " VALUES (?,?,?,?,?,?,?)",
            (uid, email, name, _hash(password, salt), salt, ITERATIONS,
             datetime.now().isoformat(timespec="seconds")),
        )
    store.user_dir(uid)
    return True, "account_created", uid


def login(email: str, password: str) -> tuple[bool, str, str | None]:
    """Check credentials. Returns (ok, message_key, user_id)."""
    init_db()
    email = _normalise(email)
    if not email or not password:
        return False, "err_bad_login", None
    with _connect() as conn:
        row = conn.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
    if row is None:
        return False, "err_bad_login", None
    candidate = _hash(password, row["salt"], row["iterations"])
    if not _compare(candidate, row["pw_hash"]):
        return False, "err_bad_login", None
    return True, "welcome_back", row["id"]


def _compare(a: str, b: str) -> bool:
    if len(a) != len(b):
        return False
    diff = 0
    for x, y in zip(a, b):
        diff |= ord(x) ^ ord(y)
    return diff == 0


def get_user(uid: str) -> dict | None:
    init_db()
    with _connect() as conn:
        row = conn.execute("SELECT id, email, name, created_at FROM users WHERE id=?",
                           (uid,)).fetchone()
    return dict(row) if row else None


def count_users() -> int:
    init_db()
    with _connect() as conn:
        return int(conn.execute("SELECT COUNT(*) AS n FROM users").fetchone()["n"])
