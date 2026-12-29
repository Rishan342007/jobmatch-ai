"""The agent: tools, memory and a planning loop.

Two planners share one tool surface:
  * local planner  - keyword/regex intent routing, deterministic, no key needed
  * LLM planner    - function calling when an API key exists (see llm.py)

Both call the same functions, so the answers agree and every number is traceable.
The UI shows the tool trace, which is the visible difference between an agent and
a chatbot.
"""

from __future__ import annotations

import difflib
import json
import re
from pathlib import Path

from . import llm, store, tracker
from .i18n import detect_lang, t
from .interview import generate_questions, answer_skeleton
from .jobs import distance_from, filter_jobs, find_job, search_places
from .matcher import ats_score, gap_plan, rank_jobs, score_job
from .tailoring import cover_letter, email_draft, tailored_summary



# --------------------------------------------------------------------------
# Memory: persisted notes, the last job discussed, and stated preferences
# --------------------------------------------------------------------------

class Memory:
    def __init__(self) -> None:
        self.data = {"notes": [], "last_job_id": None, "facts": {}}
        try:
            self.data.update(json.loads(store.memory_path().read_text(encoding="utf-8")))
        except (OSError, json.JSONDecodeError):
            pass

    def save(self) -> None:
        store.memory_path().write_text(json.dumps(self.data, indent=2), encoding="utf-8")

    def remember(self, note: str) -> None:
        note = note.strip()
        if note and note not in self.data["notes"]:
            self.data["notes"].append(note)
            self.data["notes"] = self.data["notes"][-40:]
            self.save()

    def set_last_job(self, job_id: str) -> None:
        self.data["last_job_id"] = job_id
        self.save()

    @property
    def notes(self) -> list[str]:
        return list(self.data.get("notes", []))

    @property
    def last_job_id(self):
        return self.data.get("last_job_id")


# --------------------------------------------------------------------------
# Tool implementations
# --------------------------------------------------------------------------

def _job_line(job: dict) -> str:
    m = job["match"]
    days = job.get("days_left")
    when = f"{days} days left" if isinstance(days, int) and days >= 0 else "closed"
    return (f"**{job['company']} — {job['title']}** · {m['score']:.0f}% · {job['city']} · "
            f"{job.get('pay_text', '')} · {when}")


def tool_search_jobs(args, ctx) -> dict:
    jobs = ctx["jobs"]
    found = filter_jobs(
        jobs,
        query=args.get("query", "") or "",
        locations=[args["location"]] if args.get("location") else None,
        types=[args["type"]] if args.get("type") else None,
        min_pay=int(args.get("min_pay") or 0),
        max_km=args.get("max_km"),
        home=ctx["prefs"].get("home", "Chengalpattu"),
    )
    ranked = rank_jobs(found, ctx["profile"], ctx["prefs"])[: int(args.get("limit") or 6)]
    return {
        "count": len(found),
        "jobs": [{"id": j["id"], "company": j["company"], "title": j["title"], "city": j["city"],
                  "score": j["match"]["score"], "pay": j.get("pay_text"),
                  "days_left": j.get("days_left")} for j in ranked],
        "jobs_full": ranked,
    }


def tool_top_matches(args, ctx) -> dict:
    ranked = rank_jobs(ctx["jobs"], ctx["profile"], ctx["prefs"])[: int(args.get("limit") or 5)]
    return {"jobs": [{"id": j["id"], "company": j["company"], "title": j["title"],
                      "city": j["city"], "score": j["match"]["score"],
                      "pay": j.get("pay_text"), "days_left": j.get("days_left")} for j in ranked],
            "jobs_full": ranked}


def tool_job_detail(args, ctx) -> dict:
    job = _resolve_job(args.get("job", ""), ctx["jobs"]) or find_job(ctx["jobs"], str(args.get("job_id", "")))
    if not job:
        return {"error": "job not found"}
    scored = dict(job)
    scored["match"] = score_job(job, ctx["profile"], ctx["prefs"])
    ctx["memory"].set_last_job(job["id"])
    return {"job": {k: scored[k] for k in ("id", "company", "title", "city", "location", "pay_text",
                                           "type", "work_mode", "deadline", "apply_url",
                                           "required_skills", "nice_to_have", "description")},
            "match": scored["match"]}


def tool_skill_gap(args, ctx) -> dict:
    job = _resolve_job(args.get("job", ""), ctx["jobs"])
    if not job:
        return {"error": "job not found"}
    ctx["memory"].set_last_job(job["id"])
    plan = gap_plan(job, ctx["profile"])
    return {"job": f"{job['company']} — {job['title']}", "missing": [m["skill"] for m in plan["missing"]],
            "plan": plan["weeks"], "detail": plan["missing"]}


def tool_ats(args, ctx) -> dict:
    job = _resolve_job(args.get("job", ""), ctx["jobs"])
    if not job:
        return {"error": "job not found"}
    ctx["memory"].set_last_job(job["id"])
    return ats_score(job, ctx["profile"])


def tool_deadlines(args, ctx) -> dict:
    within = int(args.get("within_days") or 21)
    rows = [j for j in ctx["jobs"] if isinstance(j.get("days_left"), int) and 0 <= j["days_left"] <= within]
    rows.sort(key=lambda j: j["days_left"])
    return {"count": len(rows), "jobs": [{"id": j["id"], "company": j["company"], "title": j["title"],
                                          "days_left": j["days_left"], "deadline": j["deadline"]} for j in rows]}


def tool_cover_letter(args, ctx) -> dict:
    job = _resolve_job(args.get("job", ""), ctx["jobs"])
    if not job:
        return {"error": "job not found"}
    match = score_job(job, ctx["profile"], ctx["prefs"])
    ctx["memory"].set_last_job(job["id"])
    return {"job": f"{job['company']} — {job['title']}", "letter": cover_letter(ctx["profile"], job, match)}


def tool_email(args, ctx) -> dict:
    job = _resolve_job(args.get("job", ""), ctx["jobs"])
    if not job:
        return {"error": "job not found"}
    subject, body = email_draft(ctx["profile"], job)
    return {"job": f"{job['company']} — {job['title']}", "subject": subject, "body": body}


def tool_interview(args, ctx) -> dict:
    job = _resolve_job(args.get("job", ""), ctx["jobs"])
    if not job:
        return {"error": "job not found"}
    ctx["memory"].set_last_job(job["id"])
    return {"job": f"{job['company']} — {job['title']}",
            "questions": generate_questions(job, ctx["profile"], limit=int(args.get("limit") or 8))}


def tool_compare(args, ctx) -> dict:
    ids = args.get("jobs") or []
    jobs = [j for j in ctx["jobs"] if j["id"] in ids or j["company"].lower() in str(ids).lower()]
    return {"jobs": [{"id": j["id"], "company": j["company"], "title": j["title"],
                      "score": score_job(j, ctx["profile"], ctx["prefs"])["score"]} for j in jobs]}


def tool_remember(args, ctx) -> dict:
    note = str(args.get("note", "")).strip()
    if note:
        ctx["memory"].remember(note)
    return {"notes": ctx["memory"].notes}


def tool_bookmark(args, ctx) -> dict:
    job = _resolve_job(args.get("job", ""), ctx["jobs"])
    if not job:
        return {"error": "job not found"}
    tracker.bookmark(job)
    return {"bookmarked": f"{job['company']} — {job['title']}", "count": len(tracker.bookmarked_ids())}


def tool_resume_tips(args, ctx) -> dict:
    profile = ctx["profile"]
    best = rank_jobs(ctx["jobs"], profile, ctx["prefs"])[0]
    ats = ats_score(best, profile)
    tips = []
    if not profile.get("email"):
        tips.append("Add an email address at the top of the resume.")
    if not profile.get("links"):
        tips.append("Add a LinkedIn or GitHub link - recruiters check both.")
    if len(profile.get("skills", [])) < 8:
        tips.append("List at least 8 concrete tools/skills (ATS filters match keywords).")
    if not profile.get("achievements"):
        tips.append("Add achievements with numbers: rank, percentage, competition, certification.")
    if ats["word_count"] < 250:
        tips.append("The resume is short for ATS - aim for 250-900 words with project detail.")
    if ats["word_count"] > 900:
        tips.append("Trim to one page; keep the projects that match the roles you apply for.")
    missing = ats["keyword_missing"][:5]
    if missing:
        tips.append("For the strongest current match, add these keywords if you have used them: "
                    + ", ".join(missing))
    if not tips:
        tips.append("The resume is in good shape. Keep one version per role family.")
    return {"tips": tips, "based_on": f"{best['company']} — {best['title']}", "ats": ats["score"]}


TOOLS = {
    "search_jobs": tool_search_jobs,
    "top_matches": tool_top_matches,
    "job_detail": tool_job_detail,
    "skill_gap": tool_skill_gap,
    "ats_check": tool_ats,
    "deadlines": tool_deadlines,
    "cover_letter": tool_cover_letter,
    "email_draft": tool_email,
    "interview_questions": tool_interview,
    "compare_jobs": tool_compare,
    "remember": tool_remember,
    "bookmark": tool_bookmark,
    "resume_tips": tool_resume_tips,
}

TOOL_SPECS = [
    {"type": "function", "function": {
        "name": "top_matches", "description": "Best matching jobs for the parsed resume.",
        "parameters": {"type": "object", "properties": {"limit": {"type": "integer"}}}}},
    {"type": "function", "function": {
        "name": "search_jobs", "description": "Filter jobs by location, type, minimum pay, keywords.",
        "parameters": {"type": "object", "properties": {
            "query": {"type": "string"}, "location": {"type": "string"},
            "type": {"type": "string", "enum": ["Internship", "Full-time"]},
            "min_pay": {"type": "integer"}, "limit": {"type": "integer"}}}}},
    {"type": "function", "function": {
        "name": "job_detail", "description": "Details and match breakdown for one job.",
        "parameters": {"type": "object", "properties": {"job": {"type": "string"}},
                       "required": ["job"]}}},
    {"type": "function", "function": {
        "name": "skill_gap", "description": "Missing skills and a four-week learning plan for a job.",
        "parameters": {"type": "object", "properties": {"job": {"type": "string"}}, "required": ["job"]}}},
    {"type": "function", "function": {
        "name": "ats_check", "description": "ATS keyword and format score for a job.",
        "parameters": {"type": "object", "properties": {"job": {"type": "string"}}, "required": ["job"]}}},
    {"type": "function", "function": {
        "name": "deadlines", "description": "Jobs closing within N days.",
        "parameters": {"type": "object", "properties": {"within_days": {"type": "integer"}}}}},
    {"type": "function", "function": {
        "name": "cover_letter", "description": "Generate a cover letter for a job.",
        "parameters": {"type": "object", "properties": {"job": {"type": "string"}}, "required": ["job"]}}},
    {"type": "function", "function": {
        "name": "email_draft", "description": "Generate the application email for a job.",
        "parameters": {"type": "object", "properties": {"job": {"type": "string"}}, "required": ["job"]}}},
    {"type": "function", "function": {
        "name": "interview_questions", "description": "Interview questions with tips for a job.",
        "parameters": {"type": "object", "properties": {"job": {"type": "string"}}, "required": ["job"]}}},
    {"type": "function", "function": {
        "name": "remember", "description": "Store a fact or preference the user states.",
        "parameters": {"type": "object", "properties": {"note": {"type": "string"}}, "required": ["note"]}}},
    {"type": "function", "function": {
        "name": "bookmark", "description": "Bookmark a job for later.",
        "parameters": {"type": "object", "properties": {"job": {"type": "string"}}, "required": ["job"]}}},
    {"type": "function", "function": {
        "name": "resume_tips", "description": "Resume strength tips based on the ATS checks.",
        "parameters": {"type": "object", "properties": {}}}},
]


# --------------------------------------------------------------------------
# Job resolution from free text
# --------------------------------------------------------------------------

def _resolve_job(text: str, jobs: list[dict]) -> dict | None:
    if not text:
        return None
    low = str(text).lower()
    m = re.search(r"\bj\d{3}\b", low)
    if m:
        job = find_job(jobs, m.group(0))
        if job:
            return job
    best, best_score = None, 0.0
    for job in jobs:
        hay = f"{job['company']} {job['title']}".lower()
        score = 0.0
        if job["company"].lower() in low:
            score += 0.7
        if job["title"].lower() in low:
            score += 0.7
        score = max(score, difflib.SequenceMatcher(None, hay, low).ratio())
        tokens = [t for t in re.findall(r"[a-z]{3,}", low) if t in hay]
        score += 0.12 * len(tokens)
        if score > best_score:
            best, best_score = job, score
    return best if best_score >= 0.55 else None


# --------------------------------------------------------------------------
# Local planner
# --------------------------------------------------------------------------

HELP = (
    "I can work on the job list and your resume. Try:\n"
    "- *which company suits me best?*\n"
    "- *which jobs are near Chengalpattu?*\n"
    "- *what skills do I need for Valeo?*\n"
    "- *show internships above 20000*\n"
    "- *what closes in the next 10 days?*\n"
    "- *write a cover letter for Zoho*\n"
    "- *interview questions for Tessolve*\n"
    "- *how is my ATS score?*\n"
    "- *remember that I prefer Chennai*"
)


def _plan_local(text: str, ctx: dict) -> tuple[str, dict]:
    low = text.lower().strip()
    jobs = ctx["jobs"]
    memory: Memory = ctx["memory"]

    m = re.search(r"(?:remember|note|சேமி|நினைவில்)\s*(?:that|:)?\s*(.+)", text, re.I)
    if low.startswith(("remember", "note that")) and m:
        return "remember", {"note": m.group(1).strip()}

    if re.search(r"\b(help|what can you do|enna panna mudiyum)\b", low):
        return "__help__", {}

    job = _resolve_job(text, jobs)
    last_job = find_job(jobs, memory.last_job_id) if memory.last_job_id else None
    target = job or last_job
    target_arg = target["company"] if target else ""

    if "cover letter" in low or "கவர்" in low:
        return "cover_letter", {"job": target_arg}
    if "email" in low and ("draft" in low or "write" in low or "application" in low):
        return "email_draft", {"job": target_arg}
    if "interview" in low or "question" in low or "கேள்வி" in low:
        return "interview_questions", {"job": target_arg}
    if "ats" in low:
        return "ats_check", {"job": target_arg}
    if any(k in low for k in ("skill", "learn", "gap", "course", "திறன்")):
        return "skill_gap", {"job": target_arg}
    if any(k in low for k in ("deadline", "last date", "closing", "days left", "கடைசி")):
        within = 21
        num = re.search(r"(\d+)\s*(?:day|days|நாள்)", low)
        if num:
            within = int(num.group(1))
        return "deadlines", {"within_days": within}
    if "resume" in low and any(k in low for k in ("tip", "improve", "strength", "better")):
        return "resume_tips", {}
    if "bookmark" in low or "save" in low and job:
        return "bookmark", {"job": target_arg}
    if "compare" in low:
        ids = re.findall(r"\bj\d{3}\b", low)
        if len(ids) >= 2:
            return "compare_jobs", {"jobs": ids}
        ranked = rank_jobs(jobs, ctx["profile"], ctx["prefs"])[:2]
        return "compare_jobs", {"jobs": [j["id"] for j in ranked]}

    places = search_places(low)
    if places or re.search(r"\bnear\b|அருகில்", low):
        return "search_jobs", {"location": places[0] if places else None, "limit": 6}
    if "intern" in low:
        return "search_jobs", {"type": "Internship", "limit": 6}
    if "full time" in low or "full-time" in low or "job" in low and "intern" not in low:
        if "full" in low:
            return "search_jobs", {"type": "Full-time", "limit": 6}

    pay = re.search(r"(?:above|over|more than|₹)\s*([0-9][0-9,]{3,})", low)
    if pay and any(k in low for k in ("salary", "pay", "stipend", "₹")):
        amount = int(pay.group(1).replace(",", ""))
        return "search_jobs", {"min_pay": amount, "limit": 6}

    if any(k in low for k in ("which company", "best", "suit", "top", "recommend", "match",
                              "எந்த", "பொருந்த")):
        return "top_matches", {"limit": 5}

    if job:
        return "job_detail", {"job": job["company"]}

    return "search_jobs", {"query": text, "limit": 6}


def _format_result(tool: str, result: dict, ctx: dict) -> str:
    profile = ctx["profile"]
    lang = ctx.get("lang", "en")
    if result.get("error"):
        return f"{t('ans_no_match', lang)} {HELP}"

    if tool in ("top_matches", "search_jobs"):
        jobs = result.get("jobs_full") or []
        if not jobs:
            return t("ans_no_match", lang)
        head = f"**{t('ans_best', lang)}**" if tool == "top_matches" else \
               f"**{result.get('count', len(jobs))} {t('ans_matching', lang)}**"
        lines = [head, ""]
        for i, job in enumerate(jobs, 1):
            lines.append(f"{i}. {_job_line(job)}")
            if job["match"]["matched_skills"]:
                lines.append(f"    - {t('ans_have', lang)}: {', '.join(job['match']['matched_skills'][:4])}")
            if job["match"]["missing_required"]:
                lines.append(f"    - {t('ans_add', lang)}: {', '.join(job['match']['missing_required'][:3])}")
        lines.append("")
        lines.append("Open *Matches* for the full cards, or ask me about any one of them.")
        return "\n".join(lines)

    if tool == "job_detail":
        job, m = result["job"], result["match"]
        parts = m["parts"]
        return "\n".join([
            f"**{job['company']} — {job['title']}**",
            f"{job['location']} · {job['type']} · {job['pay_text']} · closes {job['deadline']}",
            "",
            f"**Match {m['score']:.0f}%** — {m['verdict']}",
            f"- Skills {parts['skills']['score']:.0f}/100: {parts['skills']['note']}",
            f"- Education {parts['education']['score']:.0f}/100: {parts['education']['note']}",
            f"- Location {parts['location']['score']:.0f}/100: {parts['location']['note']}",
            f"- Salary {parts['salary']['score']:.0f}/100: {parts['salary']['note']}",
            "",
            f"**{t('ans_have', lang)}:** {', '.join(m['matched_skills']) or '-'}",
            f"**{t('ans_missing', lang)}:** {', '.join(m['missing_required']) or '-'}",
            "",
            f"{t('ans_apply', lang)}: {job['apply_url']}",
        ])

    if tool == "skill_gap":
        lines = [f"**Skill gap for {result['job']}**", ""]
        if not result["missing"]:
            lines.append("You already cover every listed skill. Focus on the ATS keywords and a project story.")
        else:
            lines.append("Missing: " + ", ".join(result["missing"]))
            lines.append("")
            for item in result["detail"][:5]:
                lines.append(f"- **{item['skill']}** ({item['priority']}, ~{item['weeks']} weeks): {item['how']}")
            lines.append("")
            for week in result["plan"][:4]:
                lines.append(f"- Week {week['week']}: {week['focus']} → {week['deliverable']}")
        return "\n".join(lines)

    if tool == "ats_check":
        return "\n".join([
            f"**ATS score {result['score']:.0f}/100** — {result['band']}",
            f"Keyword coverage {result['keyword_coverage']:.0f}% · {result['word_count']} words",
            f"Missing keywords: {', '.join(result['keyword_missing']) or 'none'}",
            "Fix first: " + ("; ".join(c["label"] for c in result["checks"] if not c["ok"]) or "nothing - it is clean"),
        ])

    if tool == "deadlines":
        if not result["count"]:
            return "Nothing closes in that window."
        lines = [f"**{result['count']} job(s) closing within {result.get('within_days', 21)} days**", ""]
        for j in result["jobs"][:10]:
            lines.append(f"- {j['deadline']} ({j['days_left']} days): **{j['company']}** — {j['title']}")
        return "\n".join(lines)

    if tool == "cover_letter":
        return f"**Cover letter for {result['job']}**\n\n```\n{result['letter']}\n```\n\nEdit it in the Job detail page before sending."

    if tool == "email_draft":
        return (f"**Application email for {result['job']}**\n\n"
                f"Subject: {result['subject']}\n\n```\n{result['body']}\n```")

    if tool == "interview_questions":
        lines = [f"**Interview prep: {result['job']}**", ""]
        for i, q in enumerate(result["questions"], 1):
            lines.append(f"{i}. {q['question']}")
            lines.append(f"   _Tip: {q['tip']}_")
        return "\n".join(lines)

    if tool == "compare_jobs":
        if not result["jobs"]:
            return "Give me two job ids (j001, j002) and I will compare them."
        lines = ["**Comparison**", ""]
        for j in result["jobs"]:
            lines.append(f"- {j['company']} — {j['title']}: **{j['score']:.0f}%**")
        best = max(result["jobs"], key=lambda j: j["score"])
        lines.append(f"\nBetter fit on the numbers: **{best['company']}**.")
        return "\n".join(lines)

    if tool == "remember":
        return t("ans_saved", lang) + "\n" + "\n".join(f"- {n}" for n in result["notes"][-5:])

    if tool == "bookmark":
        return f"Bookmarked **{result['bookmarked']}**. It is in the Tracker page under Saved."

    if tool == "resume_tips":
        lines = [f"**Resume tips** (checked against {result['based_on']}, ATS {result['ats']:.0f}/100)", ""]
        lines += [f"- {tip}" for tip in result["tips"]]
        return "\n".join(lines)

    return str(result)


def run_agent(text: str, profile: dict, prefs: dict, jobs: list[dict], memory: Memory | None = None,
              lang: str | None = None) -> dict:
    """Run one turn of the agent. Returns the answer plus the tool trace."""
    memory = memory or Memory()
    lang = lang or detect_lang(text)
    ctx = {"profile": profile, "prefs": prefs, "jobs": jobs, "memory": memory, "lang": lang}
    trace: list[dict] = []

    if llm.available():
        system = (
            "You are JobMatch AI Agent, a job-matching assistant for an engineering student in Tamil Nadu. "
            "Always call a tool to get facts; never invent jobs, scores or deadlines. "
            "Answer in the same language the user wrote in (Tamil, English, Malayalam, Telugu or Hindi), "
            "in 6 lines or fewer, with markdown, concrete numbers and the company name. "
            f"Resume skills: {', '.join(profile.get('skills', [])[:20])}. "
            f"Branch: {profile.get('branch')}, level: {profile.get('level')}, CGPA: {profile.get('cgpa')}."
        )

        def dispatch(name, args):
            fn = TOOLS.get(name)
            if not fn:
                return {"error": f"unknown tool {name}"}
            try:
                result = fn(args, ctx)
            except Exception as exc:  # noqa: BLE001 - report instead of crashing the chat
                return {"error": str(exc)}
            trace.append({"tool": name, "args": args, "result": str(result)[:300]})
            return result

        try:
            answer, llm_trace = llm.run_tool_loop(system, text, TOOL_SPECS, dispatch)
            if answer:
                return {"answer": answer, "trace": llm_trace or trace, "planner": "llm", "lang": lang}
        except Exception:  # noqa: BLE001 - any failure falls back to local planning
            pass

    tool, args = _plan_local(text, ctx)
    if tool == "__help__":
        return {"answer": HELP, "trace": [], "planner": "local", "lang": lang}

    fn = TOOLS[tool]
    try:
        result = fn(args, ctx)
    except Exception as exc:  # noqa: BLE001
        return {"answer": f"{exc}", "trace": [{"tool": tool, "args": args,
                                               "result": "error"}], "planner": "local", "lang": lang}
    trace.append({"tool": tool, "args": args, "result": str(result)[:300]})
    return {"answer": _format_result(tool, result, ctx), "trace": trace, "planner": "local", "lang": lang}
