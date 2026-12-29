"""Application tracker backed by SQLite (no server, no account, works offline)."""

from __future__ import annotations

import sqlite3
from datetime import date

from . import store

STATUSES = ["Interested", "Applied", "Interview", "Offer", "Rejected"]
STATUS_COLORS = {
    "Interested": "#8B93A7",
    "Applied": "#4C8DFF",
    "Interview": "#F2B01E",
    "Offer": "#2ECC71",
    "Rejected": "#E5534B",
}


def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(store.tracker_path())
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with _connect() as conn:
        conn.execute(
            """CREATE TABLE IF NOT EXISTS applications (
                   job_id TEXT PRIMARY KEY,
                   company TEXT, title TEXT, location TEXT,
                   status TEXT, applied_on TEXT, deadline TEXT, notes TEXT,
                   updated_at TEXT
               )"""
        )
        conn.execute(
            """CREATE TABLE IF NOT EXISTS bookmarks (
                   job_id TEXT PRIMARY KEY, company TEXT, title TEXT, saved_at TEXT
               )"""
        )


def bookmark(job: dict) -> None:
    init_db()
    with _connect() as conn:
        conn.execute(
            "INSERT OR REPLACE INTO bookmarks (job_id, company, title, saved_at) VALUES (?,?,?,datetime('now'))",
            (job["id"], job["company"], job["title"]),
        )


def unbookmark(job_id: str) -> None:
    init_db()
    with _connect() as conn:
        conn.execute("DELETE FROM bookmarks WHERE job_id=?", (job_id,))


def bookmarked_ids() -> set[str]:
    init_db()
    with _connect() as conn:
        return {r["job_id"] for r in conn.execute("SELECT job_id FROM bookmarks")}


def bookmark_rows() -> list[dict]:
    init_db()
    with _connect() as conn:
        return [dict(r) for r in conn.execute("SELECT * FROM bookmarks ORDER BY saved_at DESC")]


def upsert(job: dict, status: str = "Interested", applied_on: str | None = None,
           notes: str = "") -> None:
    init_db()
    with _connect() as conn:
        conn.execute(
            """INSERT INTO applications (job_id, company, title, location, status, applied_on,
                                         deadline, notes, updated_at)
               VALUES (?,?,?,?,?,?,?,?,datetime('now'))
               ON CONFLICT(job_id) DO UPDATE SET
                 status=excluded.status,
                 applied_on=COALESCE(excluded.applied_on, applications.applied_on),
                 notes=excluded.notes,
                 deadline=excluded.deadline,
                 updated_at=datetime('now')""",
            (job["id"], job["company"], job["title"], job["location"], status, applied_on,
             job.get("deadline"), notes),
        )


def set_status(job_id: str, status: str) -> None:
    init_db()
    with _connect() as conn:
        conn.execute("UPDATE applications SET status=?, updated_at=datetime('now') WHERE job_id=?",
                     (status, job_id))


def remove(job_id: str) -> None:
    init_db()
    with _connect() as conn:
        conn.execute("DELETE FROM applications WHERE job_id=?", (job_id,))


def rows() -> list[dict]:
    init_db()
    with _connect() as conn:
        data = [dict(r) for r in conn.execute("SELECT * FROM applications ORDER BY updated_at DESC")]
    for row in data:
        row["days_left"] = _days_left(row.get("deadline"))
    return data


def get(job_id: str) -> dict | None:
    for row in rows():
        if row["job_id"] == job_id:
            return row
    return None


def _days_left(deadline: str | None) -> int | None:
    if not deadline:
        return None
    try:
        y, m, d = (int(x) for x in deadline.split("-"))
        return (date(y, m, d) - date.today()).days
    except (ValueError, AttributeError):
        return None


def status_counts() -> dict[str, int]:
    counts = {s: 0 for s in STATUSES}
    for row in rows():
        counts[row["status"]] = counts.get(row["status"], 0) + 1
    return counts


def summary() -> dict:
    data = rows()
    upcoming = [r for r in data if (r["days_left"] or 0) >= 0 and r["status"] != "Rejected"]
    return {
        "total": len(data),
        "applied": sum(1 for r in data if r["status"] in ("Applied", "Interview", "Offer")),
        "interviews": sum(1 for r in data if r["status"] == "Interview"),
        "offers": sum(1 for r in data if r["status"] == "Offer"),
        "closing_soon": sum(1 for r in upcoming if (r["days_left"] or 99) <= 7),
        "counts": status_counts(),
    }
