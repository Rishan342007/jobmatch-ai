"""Match scoring, ATS scoring and skill-gap roadmaps.

Everything here is deterministic and explainable: every point of the score can be
traced to a named component, and every missing skill has a free way to learn it.
That is what makes the app useful without an API key.
"""

from __future__ import annotations

from .jobs import distance_from, distance_label
from .skills import learn_path

WEIGHTS = {"skills": 45, "education": 15, "location": 15, "salary": 10, "experience": 15}
LEVEL_RANK = {"10th": 1, "12th": 2, "Diploma": 3, "UG": 4, "PG": 5, "PhD": 6, None: 0}


def _overlap(have: set[str], want: list[str]) -> tuple[list[str], list[str]]:
    matched = [s for s in want if s in have]
    missing = [s for s in want if s not in have]
    return matched, missing


SOFT_SKILLS = {"Communication", "Teamwork", "Problem Solving", "Documentation", "Agile", "Excel"}


def _w(skill: str) -> float:
    """Soft skills are listed on almost every resume, so they count half."""
    return 0.5 if skill in SOFT_SKILLS else 1.0


def _weighted_cov(have: set[str], want: list[str]) -> float:
    total = sum(_w(s) for s in want)
    if not total:
        return 0.0
    return sum(_w(s) for s in want if s in have) / total


def _skill_component(profile_skills: set[str], job: dict) -> tuple[float, list[str], list[str], list[str]]:
    req = job.get("required_skills", [])
    nice = job.get("nice_to_have", [])
    matched_req, missing_req = _overlap(profile_skills, req)
    matched_nice, missing_nice = _overlap(profile_skills, nice)
    req_cov = _weighted_cov(profile_skills, req) if req else 1.0
    nice_cov = _weighted_cov(profile_skills, nice) if nice else 0.0
    score = 100 * (0.75 * req_cov + 0.25 * nice_cov)
    if req and not matched_req:
        score = min(score, 18.0)  # no core overlap: keep it low and honest
    if len(req) < 3:
        score *= 0.9  # a posting with two requirements is weak evidence of fit
    score = min(score, 98.0) * min(1.0, 0.88 + 0.02 * len(req))  # thin postings are weaker evidence
    score = min(score, 96.0)
    matched = list(dict.fromkeys(matched_req + matched_nice))
    return round(score, 1), matched, missing_req, missing_nice


def _education_component(profile: dict, job: dict) -> tuple[float, str]:
    need = job.get("education_level", "UG")
    have = profile.get("level")
    if need in (None, "any"):
        return 100.0, "No specific degree required"
    need_rank, have_rank = LEVEL_RANK.get(need, 4), LEVEL_RANK.get(have, 0)
    if have_rank >= need_rank:
        base = 100.0
        note = f"{have or 'your degree'} meets the {need} requirement"
    else:
        base = 45.0
        note = f"needs {need}; your resume shows {have or 'nothing detected'}"
    if have_rank > need_rank:
        base = 60.0
        note += f" - this role expects {need}, you are above it"
    branches = job.get("branches") or []
    if branches:
        if profile.get("branch") in branches:
            note += f", branch {profile['branch']} is on the list"
        else:
            base = min(base, 70.0)
            note += f", branch should be {'/'.join(branches)}"
    return round(base, 1), note


def _location_component(profile: dict, job: dict, prefs: dict) -> tuple[float, str]:
    home = prefs.get("home") or "Chengalpattu"
    if job.get("work_mode") == "Remote":
        return 90.0, "Remote role"
    km = distance_from(job, home)
    preferred = [c.lower() for c in (prefs.get("cities") or [])]
    if preferred and job["city"].lower() in preferred:
        return 100.0, f"{job['city']} is one of your preferred locations"
    if km is None:
        return 55.0, f"{job['city']} (distance unknown)"
    if km <= 1:
        return 100.0, f"same city as your home base ({home})"
    if km <= 15:
        return 100.0, f"{km:.0f} km from {home}"
    if km <= 35:
        return 88.0, f"{km:.0f} km from {home}"
    if km <= 80:
        return 68.0, f"{km:.0f} km from {home}"
    if km <= 300:
        return 40.0, f"{km:.0f} km from {home} - relocation likely"
    return 22.0, f"{km:.0f} km from {home} - relocation needed"


def _salary_component(job: dict, prefs: dict) -> tuple[float, str]:
    pay = job.get("pay_monthly", 0) or 0
    want = prefs.get("min_pay") or 0
    label = job.get("pay_text") or f"₹{pay:,}/month"
    if not want:
        return 82.0, f"{label} (no minimum set, so this is a neutral score)"
    if pay >= want:
        return 100.0, f"{label} meets your ₹{want:,}/month minimum"
    ratio = pay / want
    return round(max(20.0, 100 * ratio), 1), f"{label} is below your ₹{want:,}/month minimum"


def _experience_component(profile: dict, job: dict) -> tuple[float, str]:
    need = job.get("experience_years", 0) or 0
    have = profile.get("years_experience", 0) or 0
    if need <= have:
        return 100.0, f"needs {need:g} yrs, you show about {have:g} yrs"
    gap = need - have
    return round(max(20.0, 100 - 30 * gap), 1), f"needs {need:g} yrs, you show about {have:g} yrs"


def score_job(job: dict, profile: dict, prefs: dict | None = None) -> dict:
    """Score one job. Returns the total, every component and the skill detail."""
    prefs = prefs or {}
    skills = set(profile.get("skills") or [])
    skill_score, matched, missing_req, missing_nice = _skill_component(skills, job)
    edu_score, edu_note = _education_component(profile, job)
    loc_score, loc_note = _location_component(profile, job, prefs)
    sal_score, sal_note = _salary_component(job, prefs)
    exp_score, exp_note = _experience_component(profile, job)

    parts = {
        "skills": {"score": skill_score, "weight": WEIGHTS["skills"], "note":
                   f"{len(matched)} of {len(job.get('required_skills', [])) + len(job.get('nice_to_have', []))} listed skills found on the resume"},
        "education": {"score": edu_score, "weight": WEIGHTS["education"], "note": edu_note},
        "location": {"score": loc_score, "weight": WEIGHTS["location"], "note": loc_note},
        "salary": {"score": sal_score, "weight": WEIGHTS["salary"], "note": sal_note},
        "experience": {"score": exp_score, "weight": WEIGHTS["experience"], "note": exp_note},
    }
    total = sum(p["score"] * p["weight"] for p in parts.values()) / sum(WEIGHTS.values())
    km = distance_from(job, prefs.get("home") or "Chengalpattu")
    return {
        "job_id": job["id"],
        "score": round(total, 1),
        "parts": parts,
        "matched_skills": matched,
        "missing_required": missing_req,
        "missing_nice": missing_nice,
        "distance_km": km,
        "distance_label": distance_label(km, job.get("work_mode", "")),
        "verdict": verdict(total),
    }


def verdict(score: float) -> str:
    if score >= 78:
        return "Strong match"
    if score >= 60:
        return "Good match"
    if score >= 45:
        return "Possible with some upskilling"
    return "Stretch match"


def rank_jobs(jobs: list[dict], profile: dict, prefs: dict | None = None) -> list[dict]:
    scored = []
    for job in jobs:
        item = dict(job)
        item["match"] = score_job(job, profile, prefs)
        scored.append(item)
    scored.sort(key=lambda j: (-j["match"]["score"], j.get("days_left") if j.get("days_left") is not None else 999))
    return scored


# --------------------------------------------------------------------------
# ATS (Applicant Tracking System) score
# --------------------------------------------------------------------------

def ats_score(job: dict, profile: dict) -> dict:
    """How well this resume would pass an automated screen for this job."""
    text = (profile.get("raw_text") or "").lower()
    skills = set(profile.get("skills") or [])

    want = list(dict.fromkeys(job.get("required_skills", []) + job.get("nice_to_have", [])))
    hits = [s for s in want if s in skills]
    keyword_cov = len(hits) / len(want) if want else 1.0

    words = len(text.split()) if text else 0
    numbers = len([w for w in text.split() if any(ch.isdigit() for ch in w)]) if text else 0

    checks = [
        {"label": "Email address on the resume", "ok": bool(profile.get("email")), "weight": 8},
        {"label": "Phone number on the resume", "ok": bool(profile.get("phone")), "weight": 7},
        {"label": "LinkedIn or portfolio link", "ok": bool(profile.get("links")), "weight": 5},
        {"label": "Skills section with 5+ skills", "ok": len(skills) >= 5, "weight": 10},
        {"label": "Education section detected", "ok": bool(profile.get("education")), "weight": 8},
        {"label": "Projects listed", "ok": bool(profile.get("projects")), "weight": 8},
        {"label": "Achievements or certifications listed", "ok": bool(profile.get("achievements")), "weight": 6},
        {"label": "Measurable results (numbers in the text)", "ok": numbers >= 3, "weight": 8},
        {"label": "Length between 250 and 900 words", "ok": 250 <= words <= 900, "weight": 8},
        {"label": "Text-based PDF (readable by a parser)", "ok": bool(text), "weight": 8},
    ]
    format_score = sum(c["weight"] for c in checks if c["ok"]) / sum(c["weight"] for c in checks)
    total = round(100 * (0.6 * keyword_cov + 0.4 * format_score), 1)

    if total >= 80:
        band = "Strong - should pass most filters"
    elif total >= 60:
        band = "Fair - will pass some filters, tighten the keywords"
    else:
        band = "Weak - fix the gaps below before applying"

    return {
        "score": total,
        "band": band,
        "keyword_coverage": round(keyword_cov * 100, 1),
        "keyword_hits": hits,
        "keyword_missing": [s for s in want if s not in skills],
        "checks": checks,
        "word_count": words,
    }


# --------------------------------------------------------------------------
# Skill-gap roadmap
# --------------------------------------------------------------------------

def gap_plan(job: dict, profile: dict) -> dict:
    """Ordered missing skills plus a four-week plan built from them."""
    have = set(profile.get("skills") or [])
    missing_req = [s for s in job.get("required_skills", []) if s not in have]
    missing_nice = [s for s in job.get("nice_to_have", []) if s not in have]
    ordered = missing_req + missing_nice

    items = []
    for skill in ordered[:6]:
        info = learn_path(skill)
        info["priority"] = "required" if skill in missing_req else "nice to have"
        items.append(info)

    weeks = []
    bucket: list[dict] = []
    week_no, used = 1, 0.0
    for item in items:
        if used >= 4 and week_no < 4:
            weeks.append({"week": week_no, "items": bucket})
            bucket, used, week_no = [], 0.0, week_no + 1
        bucket.append(item)
        used += max(1, min(4, item["weeks"]))
    if bucket:
        weeks.append({"week": week_no, "items": bucket})
    while len(weeks) < 4:
        weeks.append({"week": len(weeks) + 1, "items": []})

    plan = []
    for w in weeks[:4]:
        if w["items"]:
            names = ", ".join(i["skill"] for i in w["items"])
            focus = f"Learn {names}"
            deliverable = f"Build one small demo that uses {w['items'][0]['skill']} and put it on GitHub"
        else:
            focus = "Revise, rebuild and apply"
            deliverable = "Re-run the ATS check, tighten the resume keywords, then apply to 3 jobs"
        plan.append({"week": w["week"], "focus": focus, "deliverable": deliverable,
                     "skills": [i["skill"] for i in w["items"]]})

    return {
        "missing": items,
        "missing_count": len(ordered),
        "weeks": plan,
        "quick_win": (items[0]["skill"] if items else None),
    }
