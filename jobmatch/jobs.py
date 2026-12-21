"""Job dataset access: loading, geo distance, filtering and text search."""

from __future__ import annotations

import json
import math
from datetime import date
from pathlib import Path

DATA_PATH = Path(__file__).parent / "data" / "jobs.json"

# Places the app can reason about, with coordinates. Used for "near me" and
# for the location component of the match score.
PLACES = {
    "Chengalpattu": (12.6819, 79.9888),
    "Maraimalai Nagar": (12.7915, 80.0244),
    "Mahindra World City": (12.7376, 80.0100),
    "Kattankulathur": (12.8230, 80.0417),
    "Vandalur": (12.8914, 80.0813),
    "Tambaram": (12.9249, 80.1000),
    "Guindy": (13.0102, 80.2207),
    "Chennai": (13.0827, 80.2707),
    "Sriperumbudur": (12.9675, 79.9430),
    "Oragadam": (12.8567, 79.9953),
    "Kanchipuram": (12.8342, 79.7036),
    "Thiruvallur": (13.1439, 79.9094),
    "Coimbatore": (11.0168, 76.9558),
    "Bangalore": (12.9716, 77.5946),
    "Hyderabad": (17.3850, 78.4867),
    "Pune": (18.5204, 73.8567),
    "Remote": None,
}


def load_jobs() -> list[dict]:
    with open(DATA_PATH, encoding="utf-8") as fh:
        payload = json.load(fh)
    jobs = payload["jobs"]
    for job in jobs:
        job["pay_label"] = job.get("pay_text") or f"₹{job.get('pay_monthly', 0):,}/month"
        job["days_left"] = days_left(job.get("deadline"))
        job["url_label"] = job["apply_url"].split("//")[-1].rstrip("/")
    return jobs


def dataset_meta() -> dict:
    with open(DATA_PATH, encoding="utf-8") as fh:
        return json.load(fh).get("_meta", {})


def days_left(deadline: str | None, today: date | None = None) -> int | None:
    if not deadline:
        return None
    today = today or date.today()
    try:
        y, m, d = (int(x) for x in deadline.split("-"))
        return (date(y, m, d) - today).days
    except (ValueError, AttributeError):
        return None


def haversine_km(a: tuple[float, float], b: tuple[float, float]) -> float:
    r = 6371.0
    lat1, lon1 = map(math.radians, a)
    lat2, lon2 = map(math.radians, b)
    dlat, dlon = lat2 - lat1, lon2 - lon1
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


def distance_from(job: dict, home: str = "Chengalpattu") -> float | None:
    """Straight-line km from a home place to the job's city."""
    if job.get("work_mode") == "Remote":
        return 0.0
    a = PLACES.get(home)
    b = PLACES.get(job.get("city", ""))
    if not a or not b:
        return None
    return round(haversine_km(a, b), 1)


def distance_label(km: float | None, work_mode: str = "") -> str:
    if work_mode == "Remote":
        return "remote"
    if km is None:
        return "distance unknown"
    if km <= 1:
        return "in your city"
    return f"{km:.0f} km away"


def filter_jobs(jobs: list[dict], *, query: str = "", locations: list[str] | None = None,
                types: list[str] | None = None, min_pay: int = 0, max_km: int | None = None,
                home: str = "Chengalpattu", only_open: bool = True) -> list[dict]:
    out = []
    q = (query or "").strip().lower()
    for job in jobs:
        if only_open and job.get("days_left") is not None and job["days_left"] < 0:
            continue
        if types and job["type"] not in types:
            continue
        if locations and job["city"] not in locations:
            continue
        if min_pay and job.get("pay_monthly", 0) < min_pay:
            continue
        if max_km is not None:
            km = distance_from(job, home)
            if km is not None and km > max_km:
                continue
        if q:
            haystack = " ".join([
                job["title"], job["company"], job["city"], job["location"], job["type"],
                job.get("description", ""), " ".join(job.get("required_skills", [])),
                " ".join(job.get("nice_to_have", [])),
            ]).lower()
            if not all(term in haystack for term in q.split()):
                continue
        out.append(job)
    return out


def find_job(jobs: list[dict], job_id: str) -> dict | None:
    for job in jobs:
        if job["id"] == job_id:
            return job
    return None


def search_places(text: str) -> list[str]:
    low = (text or "").lower()
    return [name for name in PLACES if name.lower() in low]
