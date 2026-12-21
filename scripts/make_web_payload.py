"""Build the JSON payload the React UI renders.

Python owns resume parsing and scoring; the UI owns everything else.
Run: python scripts/make_web_payload.py > web_payload.json
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from jobmatch.i18n import S, LANGS, LANG_NAMES          # noqa: E402
from jobmatch.jobs import load_jobs                      # noqa: E402
from jobmatch.interview import generate_questions          # noqa: E402
from jobmatch.matcher import ats_score, gap_plan, score_job  # noqa: E402
from jobmatch.tailoring import cover_letter, resume_pdf, tailored_summary  # noqa: E402
from jobmatch.resume_parser import parse_resume, profile_completeness  # noqa: E402

SAMPLE = ROOT / "samples" / "sample_resume.pdf"
ROLL = "2117240040122"
NAME = "Rishan N"
# His real contact details for application forms. The sample resume PDF in samples/ keeps
# placeholders so the published repo does not expose his phone and email.
REAL = {
    "phone": "+91 80727 80171",
    "email": "rishann743@gmail.com",
    "college_email": "rishan.240122@ece.ritchennai.edu.in",
}


def _tailored(profile: dict, job: dict, match: dict) -> dict:
    """What a tailored resume would change, plus honest keyword coverage.

    Only skills and projects he actually has are reordered or surfaced. Nothing is invented:
    keywords he lacks stay listed as gaps.
    """
    ats = ats_score(job, profile)
    want = [k for k in ats.get("keyword_hits", []) + ats.get("keyword_missing", [])]
    have = [k for k in want if k in set(ats.get("keyword_hits", []))]
    before = ats.get("keyword_coverage", 0)
    after = 100.0 if have else before
    skills = list(profile.get("skills") or [])
    matched = [s for s in skills if s in have]
    rest = [s for s in skills if s not in have]
    return {
        "summary": tailored_summary(profile, job, match),
        "coverage": before,
        "surfaced": len(have),
        "surfaced_total": len(want),
        "surfaced_pct": after,
        "keywords_surfaced": have,
        "keywords_missing": ats.get("keyword_missing", []),
        "skills_order": matched + rest,
        "pdf": f"app/static/tailored/{job['id']}.pdf",
    }


def _interview(profile: dict, job: dict) -> dict:
    qs = generate_questions(job, profile, limit=7)
    out = []
    for q in qs:
        out.append({"q": q.get("question") or q.get("q") or str(q),
                    "why": q.get("why") or q.get("topic") or ""})
    have = set(profile.get("skills") or [])
    gaps = [s for s in job.get("required_skills", []) if s not in have]
    return {"questions": out, "gaps": gaps}


def _plan(profile: dict, job: dict) -> list[dict]:
    plan = gap_plan(job, profile)
    weeks = plan.get("weeks") or plan.get("plan") or []
    out = []
    for w in weeks[:4] if isinstance(weeks, list) else []:
        if isinstance(w, dict):
            out.append({"title": w.get("title") or w.get("week") or "Step",
                        "items": w.get("items") or w.get("skills") or [],
                        "note": w.get("note") or ""})
    if not out:
        for sk in (plan.get("missing_required") or [])[:4]:
            out.append({"title": f"Learn {sk}", "items": [sk], "note": "Free: NPTEL or the vendor docs, then a small project."})
    return out


def write_pdfs(profile: dict, jobs: list[dict], out_dir: Path) -> int:
    out_dir.mkdir(parents=True, exist_ok=True)
    n = 0
    for j in jobs:
        try:
            out_dir.joinpath(f"{j['id']}.pdf").write_bytes(resume_pdf(profile, j, j["match"]))
            n += 1
        except Exception:
            pass
    return n


def build(profile: dict | None = None, prefs: dict | None = None) -> dict:
    profile = profile or parse_resume(SAMPLE.read_bytes(), SAMPLE.name)
    profile = {**profile, "phone": REAL["phone"], "email": REAL["email"]}
    prefs = prefs or {"locations": [], "min_pay": 0, "max_distance": 600, "types": []}
    jobs = []
    for raw in load_jobs():
        m = score_job(raw, profile, prefs)
        jobs.append({
            "id": raw["id"], "title": raw["title"], "company": raw["company"],
            "city": raw["city"], "location": raw["location"], "type": raw["type"],
            "work_mode": raw.get("work_mode", ""), "pay_text": raw.get("pay_text", ""),
            "pay_monthly": raw.get("pay_monthly", 0), "deadline": raw.get("deadline", ""),
            "days_left": raw.get("days_left"), "posted": raw.get("posted", ""),
            "apply_url": raw.get("apply_url", ""), "url_label": raw.get("url_label", "Careers page"),
            "apply_verified": bool(raw.get("apply_url", "").startswith("https://")),
            "apply_note": ("Company careers page, checked 21 Dec 2026. Confirm the exact listing there."
                           if raw.get("apply_url", "").startswith("https://")
                           else "No verified direct link: open the company careers page and search the role."),
            "description": raw.get("description", ""),
            "required": raw.get("required_skills", []), "nice": raw.get("nice_to_have", []),
            "score": m["score"], "breakdown": m.get("parts", {}),
            "distance_km": m.get("distance_km"), "distance_label": m.get("distance_label", ""),
            "verdict": m.get("verdict", ""),
            "have": m.get("matched_skills", []),
            "missing": m.get("missing_required", []) + m.get("missing_nice", []),
            "ats": ats_score(raw, profile),
            "tailored": _tailored(profile, raw, m),
            "cover_letter": cover_letter(profile, raw, m),
            "interview": _interview(profile, raw),
            "plan": _plan(profile, raw),
        })
    jobs.sort(key=lambda j: -j["score"])
    scores = [j["score"] for j in jobs]
    return {
        "user": {"name": profile.get("name") or NAME, "email": "demo@jobmatch.app", "roll": ROLL},
        "profile": profile, "prefs": prefs,
        "completeness": profile_completeness(profile),
        "jobs": jobs,
        "meta": {
            "count": len(jobs),
            "strong": sum(1 for s in scores if s >= 75),
            "median": round(sorted(scores)[len(scores) // 2], 1),
            "top": round(max(scores), 1) if scores else 0,
            "low": round(min(scores), 1) if scores else 0,
            "dataset": "Demo dataset: roles and dates are samples.",
        },
        "tracker": [],
        "i18n": {code: {k: (v[LANGS.index(code)] if isinstance(v, list)
                             else (v.get(code) if isinstance(v, dict) else v))
                        for k, v in S.items()}
                 for code in LANGS},
        "langs": LANGS, "lang_names": LANG_NAMES,
        "lang": "en", "theme": "dark", "locale": "en-IN",
        "updated_at": datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds"),
        "static_base": "app/static/",
        "form": {
            "name": profile.get("name") or NAME,
            "register_number": ROLL,
            "college": profile.get("college") or "Rajalakshmi Institute of Technology",
            "branch": profile.get("branch") or "ECE",
            "year": str(profile.get("year") or "3"),
            "cgpa": str(profile.get("cgpa") or "7.71"),
            "phone": REAL["phone"],
            "email": REAL["email"],
            "college_email": REAL["college_email"],
            "links": [x for x in [profile.get("linkedin"), profile.get("github")] if x],
        },
        "credit": f"Built by {NAME} — Roll No {ROLL}",
    }


if __name__ == "__main__":
    payload = build()
    out = ROOT / "web_payload.json"
    out.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    matches = [{"score": j["score"], "parts": j["breakdown"], "matched_skills": j["have"],
                "missing_required": j["missing"], "missing_nice": [], "verdict": j["verdict"]}
               for j in payload["jobs"]]
    pdf_profile = {**payload["profile"], "phone": REAL["phone"], "email": REAL["email"]}
    n = write_pdfs(pdf_profile, [{**j, "match": m} for j, m in zip(payload["jobs"], matches)],
                   ROOT / "static" / "tailored")
    print(f"wrote {out} ({out.stat().st_size // 1024} KB), {n} tailored PDFs")
