"""Per-user storage.

Every file the app writes (profile, agent memory, tracker database, recent
activity) lives under `.jobmatch/users/<user-id>/`, so two accounts can never
see each other's data. The demo / guest account is just another user id, so the
first-time visitor path and the logged-in path share one code path.

Nothing here needs a server or a dependency: it is files and SQLite.
"""

from __future__ import annotations

import json
import shutil
from datetime import datetime
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent / ".jobmatch"
USERS = BASE / "users"
GUEST = "guest"

_state = {"uid": GUEST}


# --------------------------------------------------------------------------
# current user
# --------------------------------------------------------------------------
def set_user(uid: str | None) -> None:
    """Point the store at a user id. Call once per rerun, before reading data."""
    _state["uid"] = (uid or GUEST).strip() or GUEST
    _migrate_legacy()


def user_id() -> str:
    return _state["uid"]


def is_guest() -> bool:
    return _state["uid"] == GUEST


def user_dir(uid: str | None = None) -> Path:
    path = USERS / (uid or _state["uid"])
    path.mkdir(parents=True, exist_ok=True)
    return path


def profile_path(uid: str | None = None) -> Path:
    return user_dir(uid) / "profile.json"


def memory_path(uid: str | None = None) -> Path:
    return user_dir(uid) / "memory.json"


def tracker_path(uid: str | None = None) -> Path:
    return user_dir(uid) / "tracker.db"


def activity_path(uid: str | None = None) -> Path:
    return user_dir(uid) / "activity.json"


# --------------------------------------------------------------------------
# profile
# --------------------------------------------------------------------------
def load_profile() -> dict | None:
    try:
        data = json.loads(profile_path().read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    return data if isinstance(data, dict) else None


def save_profile(profile: dict) -> None:
    profile_path().write_text(json.dumps(profile, indent=2, ensure_ascii=False), encoding="utf-8")


# --------------------------------------------------------------------------
# recent activity (last viewed jobs + recent searches, per user)
# --------------------------------------------------------------------------
def _now() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M")


def load_activity() -> dict:
    try:
        data = json.loads(activity_path().read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        data = {}
    data.setdefault("jobs", [])
    data.setdefault("searches", [])
    return data


def _save_activity(data: dict) -> None:
    activity_path().write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")


def log_job(job: dict) -> None:
    data = load_activity()
    jobs = [j for j in data["jobs"] if j.get("id") != job.get("id")]
    jobs.insert(0, {"id": job.get("id"), "title": job.get("title", ""),
                    "company": job.get("company", ""), "ts": _now()})
    data["jobs"] = jobs[:12]
    _save_activity(data)


def log_search(query: str) -> None:
    query = (query or "").strip()
    if len(query) < 2:
        return
    data = load_activity()
    searches = [s for s in data["searches"] if s.get("q", "").lower() != query.lower()]
    searches.insert(0, {"q": query, "ts": _now()})
    data["searches"] = searches[:8]
    _save_activity(data)


def clear_activity() -> None:
    _save_activity({"jobs": [], "searches": []})


# --------------------------------------------------------------------------
# one-time move of the pre-accounts single-user files into the guest account
# --------------------------------------------------------------------------
def _migrate_legacy() -> None:
    try:
        if not BASE.exists():
            return
        legacy = {
            "profile.json": profile_path(GUEST),
            "memory.json": memory_path(GUEST),
            "tracker.db": tracker_path(GUEST),
        }
        for name, target in legacy.items():
            src = BASE / name
            if src.exists() and not target.exists():
                shutil.copy2(src, target)
    except OSError:
        pass
