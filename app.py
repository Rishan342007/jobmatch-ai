"""JobMatch AI Agent - Streamlit application.

Built by Rishan N — Roll No 2117240040122

Run with:  streamlit run app.py
"""

from __future__ import annotations

import json
from datetime import date
from pathlib import Path

import pandas as pd
import streamlit as st

from jobmatch import auth, llm as llm_mod, store
from jobmatch import tracker
from jobmatch.agent import Memory, run_agent, tool_resume_tips
from jobmatch.i18n import LANG_NAMES, LANGS, detect_lang, t
from jobmatch.interview import answer_skeleton, generate_questions
from jobmatch.jobs import PLACES, dataset_meta, filter_jobs, find_job, load_jobs
from jobmatch.matcher import ats_score, gap_plan, score_job
from jobmatch.resume_parser import parse_resume, profile_completeness
from jobmatch.tailoring import (cover_letter, email_draft, match_report_pdf, profile_text,
                                resume_pdf, tailored_summary)
from jobmatch.ui import (breakdown_html, chip_line, empty, esc, footer, inject_css, job_table,
                         page_head, score_cell, stat_card, stats_row, table_html)

ROOT = Path(__file__).resolve().parent
SAMPLE = ROOT / "samples" / "sample_resume.pdf"
PROJECT_REPORT = ROOT / "docs" / "JobMatch_AI_Project_Report.pdf"

st.set_page_config(page_title="JobMatch AI Agent", page_icon="🎯", layout="wide",
                   initial_sidebar_state="expanded")

QP = st.query_params


def qp(key: str, default: str | None = None) -> str | None:
    val = QP.get(key)
    if isinstance(val, list):
        return val[0] if val else default
    return val or default


# --------------------------------------------------------------------------
# state
# --------------------------------------------------------------------------
DEFAULTS = {
    "lang": "en",
    "theme": "dark",
    "nav": "Matches",
    "profile": None,
    "selected_job": None,
    "compare": [],
    "extra_ach": [],
    "chat": [],
    "memory_notes": [],
    "pending_nav": None,
    "min_pay": 0,
    "max_km": 600,
    "pref_cities": [],
    "home": "Chengalpattu",
    "user_id": None,
    "user_meta": None,
    "flash": "",
}
for _k, _v in DEFAULTS.items():
    st.session_state.setdefault(_k, _v)

if qp("lang") in LANGS:
    st.session_state.lang = qp("lang")
if qp("theme") in ("dark", "light"):
    st.session_state.theme = qp("theme")
PAGE_ALIASES = {"matches": "Matches", "job": "Job detail", "compare": "Compare",
                "chat": "Chat", "tracker": "Tracker", "report": "Report", "profile": "Profile",
                "about": "About"}
if qp("job"):
    st.session_state.selected_job = qp("job")
if qp("page") and qp("page").lower() in PAGE_ALIASES:
    st.session_state.nav = PAGE_ALIASES[qp("page").lower()]

if st.session_state.pending_nav:
    st.session_state.nav = st.session_state.pending_nav
    st.session_state.pending_nav = None

LANG = st.session_state.lang


def tr(key: str) -> str:
    return t(key, LANG)


def page_hero(title: str, subtitle: str) -> None:
    page_head(title, subtitle, tr("credit"))


def job_href(job: dict) -> str:
    """A real link to a posting, keeping the session token and demo flag."""
    parts = [f"page=job", f"job={job['id']}"]
    for key in ("s", "demo", "lang", "theme"):
        if qp(key):
            parts.append(f"{key}={qp(key)}")
    return "?" + "&".join(parts)


@st.cache_data(show_spinner=False)
def get_jobs():
    return load_jobs()


@st.cache_data(show_spinner=False, max_entries=8)
def parse_cached(data: bytes, name: str) -> dict:
    """Parsing a PDF is the slowest thing here, so it is cached by file bytes."""
    return parse_resume(data, name)


@st.cache_data(show_spinner=False, max_entries=32)
def scores_cached(profile_json: str, prefs_json: str) -> dict:
    """Match scores depend only on the profile and the preferences."""
    profile = json.loads(profile_json)
    prefs = json.loads(prefs_json)
    return {job["id"]: score_job(job, profile, prefs) for job in get_jobs()}


JOBS = get_jobs()
META = dataset_meta()
inject_css(st.session_state.theme)


# --------------------------------------------------------------------------
# accounts: sign up, log in, or continue as guest
# --------------------------------------------------------------------------
def _reset_user_state(profile: dict | None) -> None:
    st.session_state.profile = profile
    st.session_state.chat = []
    st.session_state.memory_notes = []
    st.session_state.compare = []
    st.session_state.selected_job = None
    st.session_state["_last_query"] = None
    st.session_state["_last_upload"] = None


def _enter(uid: str) -> None:
    """Switch the app to a user: point storage at them and load their data."""
    st.session_state.user_id = uid
    store.set_user(uid)
    st.session_state.user_meta = None if uid == store.GUEST else auth.get_user(uid)
    _reset_user_state(store.load_profile())
    st.query_params["s"] = auth.create_session(uid)
    st.rerun()


def page_auth() -> None:
    left, mid, right = st.columns([1, 1.3, 1])
    with mid:
        st.markdown(
            f'<div class="jm-authcard"><div class="jm-mark">JM</div>'
            f'<h1>{esc(tr("auth_title"))}</h1><p>{esc(tr("auth_intro"))}</p></div>',
            unsafe_allow_html=True)
        st.markdown("<div style='height:14px'></div>", unsafe_allow_html=True)
        tab_login, tab_signup = st.tabs([tr("login"), tr("signup")])
        with tab_login:
            email = st.text_input(tr("email"), key="li_email", placeholder="you@college.edu")
            password = st.text_input(tr("password"), type="password", key="li_pw")
            if st.button(tr("login"), use_container_width=True, key="li_go"):
                ok, msg, uid = auth.login(email, password)
                if ok:
                    st.session_state.flash = tr(msg)
                    _enter(uid)
                else:
                    st.error(tr(msg))
        with tab_signup:
            name = st.text_input(tr("your_name"), key="su_name")
            email2 = st.text_input(tr("email"), key="su_email", placeholder="you@college.edu")
            pw1 = st.text_input(tr("password"), type="password", key="su_pw1")
            pw2 = st.text_input(tr("confirm_password"), type="password", key="su_pw2")
            if st.button(tr("create_account"), use_container_width=True, key="su_go"):
                ok, msg, uid = auth.signup(email2, pw1, pw2, name)
                if ok:
                    st.session_state.flash = tr(msg)
                    _enter(uid)
                else:
                    st.error(tr(msg))
        st.markdown("<div style='height:8px'></div>", unsafe_allow_html=True)
        if st.button(tr("guest_cta"), use_container_width=True, key="guest_go"):
            _enter(store.GUEST)
        st.markdown(f'<div class="jm-authnote">{esc(tr("guest_note"))}</div>', unsafe_allow_html=True)
        st.markdown(f'<div class="jm-authnote">{esc(tr("credit"))}</div>', unsafe_allow_html=True)


if not st.session_state.user_id:
    _token = qp("s")
    _uid = auth.user_for_token(_token) if _token else None
    if _uid:
        st.session_state.user_id = _uid
        st.session_state.user_meta = None if _uid == store.GUEST else auth.get_user(_uid)
        _reset_user_state(store.load_profile())

_SPA = qp("ui") != "classic" and (ROOT / "web" / "index.html").exists()
if not st.session_state.user_id and _SPA:
    # Cold visitor: open straight into guest mode with the demo resume loaded, so the
    # live link shows a working app with no upload and no account. Login stays at ?ui=classic.
    st.session_state.user_id = store.GUEST
    store.set_user(store.GUEST)
    st.session_state.user_meta = None
    _reset_user_state(store.load_profile())

if not st.session_state.user_id:
    page_auth()
    st.stop()

store.set_user(st.session_state.user_id)
MEMORY = Memory()


def current_prefs() -> dict:
    return {
        "home": st.session_state.home,
        "cities": st.session_state.pref_cities,
        "min_pay": st.session_state.min_pay,
        "max_km": st.session_state.max_km,
    }


def go(page: str, job_id: str | None = None) -> None:
    if job_id:
        st.session_state.selected_job = job_id
    st.session_state.pending_nav = page
    st.rerun()


def use_profile(profile: dict, save: bool = False) -> None:
    st.session_state.profile = profile
    if save:
        store.save_profile(profile)


def load_demo_profile() -> bool:
    if not SAMPLE.exists():
        return False
    profile = parse_cached(SAMPLE.read_bytes(), SAMPLE.name)
    use_profile(profile)
    return True


def rank(jobs: list[dict], prefs: dict | None = None) -> list[dict]:
    """Attach cached match scores to jobs, then order by score."""
    profile = st.session_state.profile
    if not profile:
        return []
    prefs = prefs or current_prefs()
    scores = scores_cached(json.dumps(profile, sort_keys=True, default=str),
                           json.dumps(prefs, sort_keys=True, default=str))
    out = []
    for job in jobs:
        item = dict(job)
        item["match"] = scores.get(job["id"]) or score_job(job, profile, prefs)
        out.append(item)
    out.sort(key=lambda j: (-j["match"]["score"],
                            j.get("days_left") if j.get("days_left") is not None else 999))
    return out


def ranked_all():
    return rank(JOBS)


# --------------------------------------------------------------------------
# notifications + top bar
# --------------------------------------------------------------------------
def notifications() -> dict:
    """Urgent items (next 7 days), plus the next deadlines for context."""
    urgent: list[dict] = []
    upcoming: list[dict] = []
    for job in ranked_all():
        days = job.get("days_left")
        if not isinstance(days, int) or days < 0:
            continue
        entry = {"icon": "!", "title": f"{job['title']} · {job['company']}",
                 "note": f"{tr('closing_7')} · {days} {tr('days_left')}"}
        if days <= 7:
            urgent.append(entry)
        elif days <= 21:
            upcoming.append({**entry, "icon": "◷",
                             "note": f"{tr('deadline')} · {days} {tr('days_left')}"})
    for row in tracker.rows():
        days = row.get("days_left")
        if isinstance(days, int) and 0 <= days <= 7 and row.get("status") != "Rejected":
            urgent.append({"icon": "◷", "title": f"{row['company']} — {row['title']}",
                           "note": f"{tr('due_soon')} · {row['status']} · {days} {tr('days_left')}"})
    return {"urgent": urgent, "upcoming": upcoming[:4]}


def topbar() -> None:
    meta = st.session_state.get("user_meta") or {}
    left, right = st.columns([3.6, 1.15])
    with left:
        who = (meta.get("name") or meta.get("email")) if meta else tr("guest_mode")
        sub = meta.get("email", "") if meta else tr("guest_note")
        dot = "" if meta else " guest"
        st.markdown(f'<div class="jm-topline"><span class="jm-dot{dot}"></span>'
                    f'<b style="color:var(--text)">{esc(who)}</b> · {esc(sub)}</div>',
                    unsafe_allow_html=True)
    notes = notifications()
    with right:
        label = f"🔔  {len(notes['urgent'])}" if notes["urgent"] else "🔔"
        with st.popover(label):
            st.markdown(f"**{tr('notifications')}**")
            if not notes["urgent"]:
                st.caption(tr("no_notifications"))
            for note in notes["urgent"][:8]:
                st.markdown(
                    f'<div class="jm-notif"><div class="ic">{note["icon"]}</div>'
                    f'<div><div>{esc(note["title"])}</div>'
                    f'<div class="t">{esc(note["note"])}</div></div></div>',
                    unsafe_allow_html=True)
            if notes["upcoming"]:
                st.markdown(f'<div class="jm-section">{tr("coming_up")}</div>', unsafe_allow_html=True)
                for note in notes["upcoming"]:
                    st.markdown(
                        f'<div class="jm-notif"><div class="ic info">{note["icon"]}</div>'
                        f'<div><div>{esc(note["title"])}</div>'
                        f'<div class="t">{esc(note["note"])}</div></div></div>',
                        unsafe_allow_html=True)


# --------------------------------------------------------------------------
# sidebar
# --------------------------------------------------------------------------
with st.sidebar:
    _meta = st.session_state.get("user_meta") or {}
    _name = (_meta.get("name") or _meta.get("email")) if _meta else tr("guest_mode")
    _sub = _meta.get("email", "") if _meta else tr("guest_mode")
    _initials = "".join(w[0] for w in str(_name).split()[:2]).upper() or "JM"
    st.markdown(
        f'<div class="jm-user"><div class="av">{esc(_initials)}</div>'
        f'<div><div class="nm">{esc(_name)}</div><div class="em">{esc(_sub)}</div></div></div>',
        unsafe_allow_html=True)
    if st.button(tr("logout"), use_container_width=True, key="logout"):
        auth.drop_session(qp("s") or "")
        st.session_state.user_id = None
        st.session_state.user_meta = None
        _reset_user_state(None)
        store.set_user(store.GUEST)
        st.query_params.pop("s", None)
        st.rerun()

    st.markdown(f'<div class="jm-brand">{tr("app_name")}</div>', unsafe_allow_html=True)
    st.markdown(f'<div class="jm-credit">{tr("credit")}</div>', unsafe_allow_html=True)
    st.markdown("<div style='height:10px'></div>", unsafe_allow_html=True)

    NAV_LABELS = {k: tr(v) for k, v in {
        "Matches": "nav_matches", "Job detail": "nav_job", "Compare": "nav_compare",
        "Chat": "nav_chat", "Tracker": "nav_tracker", "Report": "nav_report",
        "Profile": "nav_profile", "About": "nav_about"}.items()}
    st.radio("nav", list(NAV_LABELS), key="nav",
             format_func=lambda k: NAV_LABELS[k], label_visibility="collapsed")

    st.divider()
    st.caption(tr("language").upper())
    if hasattr(st, "segmented_control"):
        lang = st.segmented_control(tr("language"), LANGS, default=LANG,
                                    format_func=lambda code: LANG_NAMES[code], key="lang_seg",
                                    label_visibility="collapsed")
        theme = st.segmented_control(
            tr("theme"), ["dark", "light"], default=st.session_state.theme,
            format_func=lambda m: tr("theme_dark") if m == "dark" else tr("theme_light"),
            key="theme_seg", label_visibility="collapsed")
    else:
        lang = st.selectbox(tr("language"), LANGS, index=LANGS.index(LANG),
                            format_func=lambda code: LANG_NAMES[code], key="lang_select")
        theme = st.radio(tr("theme"), ["dark", "light"], index=["dark", "light"].index(st.session_state.theme),
                         format_func=lambda m: tr("theme_dark") if m == "dark" else tr("theme_light"),
                         horizontal=True)
    if lang and lang != st.session_state.lang:
        st.session_state.lang = lang
        st.rerun()
    if theme and theme != st.session_state.theme:
        st.session_state.theme = theme
        st.rerun()

    st.divider()
    st.markdown(f"**{tr('resume')}**")
    if st.button(tr("demo_resume"), use_container_width=True):
        if load_demo_profile():
            st.rerun()
    uploaded = st.file_uploader(tr("upload_resume"), type=["pdf"], label_visibility="collapsed")
    if uploaded is not None:
        data = uploaded.getvalue()
        if st.session_state.get("_last_upload") != uploaded.name + str(len(data)):
            skel = st.empty()
            skel.markdown('<div class="jm-skel w60"></div><div class="jm-skel w40"></div>'
                          '<div class="jm-skel w60"></div>', unsafe_allow_html=True)
            profile = parse_cached(data, uploaded.name)
            skel.empty()
            use_profile(profile, save=True)
            st.session_state["_last_upload"] = uploaded.name + str(len(data))
            st.rerun()

    profile = st.session_state.profile
    if profile:
        score = profile_completeness(profile)
        st.progress(min(1.0, score / 100))
        st.caption(f"{tr('completeness')}: {score}% · {len(profile.get('skills', []))} {tr('skills')}")
        if profile.get("warnings"):
            with st.expander(tr("warnings")):
                for warning in profile["warnings"]:
                    st.caption(f"- {warning}")
    else:
        st.caption(tr("no_resume"))

    st.divider()
    st.markdown(f"**{tr('preferences')}**")
    st.selectbox(tr("home_base"), list(PLACES), key="home")
    st.multiselect(tr("preferred_locations"), sorted({j["city"] for j in JOBS}), key="pref_cities")
    st.slider(tr("min_pay"), 0, 60000, step=1000, key="min_pay")
    st.slider(tr("max_distance"), 5, 600, step=5, key="max_km")

# --------------------------------------------------------------------------
# pages
# --------------------------------------------------------------------------
def page_matches() -> None:
    profile = st.session_state.profile
    if not profile:
        page_hero(tr("app_name"), tr("no_resume"))
        st.stop()

    ranked = ranked_all()
    strong = sum(1 for j in ranked if j["match"]["score"] >= 75)
    closing = sum(1 for j in ranked if isinstance(j.get("days_left"), int) and 0 <= j["days_left"] <= 7)
    summary = tracker.summary()

    page_hero(f"{profile.get('name') or 'Student'} — {tr('app_name')}", tr("app_tagline"))
    st.markdown(stats_row([
        stat_card(tr("results"), str(len(ranked)), "postings in the demo set"),
        stat_card(tr("match") + " ≥ 75%", f"{strong}", "strong matches"),
        stat_card(tr("closing_soon"), str(closing), "≤ 7 " + tr("days_left")),
        stat_card(tr("total_tracked"), str(summary["total"]), "applications"),
    ]), unsafe_allow_html=True)

    with st.container():
        st.markdown(f'<div class="jm-eyebrow">{tr("filters")}</div>', unsafe_allow_html=True)
        f1, f2, f3 = st.columns([2, 1.5, 1.2])
        query = f1.text_input(tr("search"), placeholder=tr("search_placeholder"), label_visibility="collapsed")
        locs = f2.multiselect(tr("preferred_locations"), sorted({j["city"] for j in JOBS}),
                              placeholder=tr("preferred_locations"), label_visibility="collapsed")
        types = f3.multiselect(tr("job_type"), ["Internship", "Full-time"],
                               placeholder=tr("job_type"), label_visibility="collapsed")
        g1, g2, g3 = st.columns([1.4, 1.4, 1])
        pay = g1.slider(tr("min_pay"), 0, 60000, st.session_state.min_pay, step=1000)
        km = g2.slider(tr("max_distance"), 5, 600, st.session_state.max_km, step=5)
        sort_key = g3.selectbox(tr("sort_by"), ["match", "deadline", "pay"],
                                format_func=lambda k: {"match": tr("sort_match"),
                                                       "deadline": tr("sort_deadline"),
                                                       "pay": tr("sort_pay")}[k])

    prefs = dict(current_prefs())
    prefs.update({"min_pay": pay, "max_km": km})
    found = filter_jobs(JOBS, query=query, locations=locs or None, types=types or None,
                        min_pay=pay, max_km=km, home=prefs["home"])
    if query and query != st.session_state.get("_last_query"):
        store.log_search(query)
        st.session_state["_last_query"] = query
    ranked = rank(found, prefs)
    if sort_key == "deadline":
        ranked.sort(key=lambda j: j.get("days_left") if j.get("days_left") is not None else 999)
    elif sort_key == "pay":
        ranked.sort(key=lambda j: -j.get("pay_monthly", 0))

    st.caption(f"{len(ranked)} {tr('results')} · {tr('demo_data_note')}")
    if not ranked:
        st.warning(tr("no_results"))
        return

    st.markdown(job_table(ranked[:30], job_href,
                          [tr("col_role"), tr("col_company"), tr("col_location"), tr("type"),
                           tr("pay"), tr("match"), tr("days_left")]),
                unsafe_allow_html=True)
    st.caption(tr("row_hint"))


def page_job_detail() -> None:
    profile = st.session_state.profile
    if not profile:
        page_hero(tr("app_name"), tr("no_resume"))
        st.stop()
    page_hero(tr("nav_job"), tr("job_intro"))

    ranked = ranked_all()
    options = [j["id"] for j in ranked]
    if not options:
        st.warning(tr("no_results"))
        return
    default_id = st.session_state.selected_job or options[0]
    if default_id not in options:
        default_id = options[0]
    idx = options.index(default_id)

    pick = st.selectbox(
        tr("selected_job"), options, index=idx,
        format_func=lambda jid: (lambda j: f"{j['company']} — {j['title']}  ({j['match']['score']:.0f}%)")(
            find_job(ranked, jid)),
    )
    st.session_state.selected_job = pick
    job = find_job(ranked, pick)
    match = job["match"]
    saved = tracker.bookmarked_ids()
    activity = store.load_activity()
    if (activity["jobs"][0]["id"] if activity["jobs"] else None) != job["id"]:
        store.log_job(job)

    st.markdown(
        f"""<div class="jm-card" style="padding:22px 24px"><div class="jm-job"><div class="jm-job-main">
        <div class="jm-eyebrow">{job['company']} · {job['location']}</div>
        <p class="jm-title" style="font-size:1.45rem;margin-top:6px">{job['title']}</p>
        <div class="jm-sub">{job.get('work_mode','')} · {match['distance_label']} · {job['education_level']}</div>
        <div class="jm-row">
          <span class="jm-pill accent">{job['type']}</span>
          <span class="jm-pill">{job.get('pay_text','')}</span>
          <span class="jm-pill warn">{job['deadline']} · {job.get('days_left')} {tr('days_left')}</span>
        </div></div>{score_cell(match['score'])}</div></div>""",
        unsafe_allow_html=True,
    )

    b1, b2, b3, b4 = st.columns([1.4, 1.3, 1.1, 1.6])
    b1.link_button(tr("apply_official"), job["apply_url"], use_container_width=True)
    label = ("★ " + tr("bookmarked")) if job["id"] in saved else ("☆ " + tr("bookmark"))
    if b2.button(label, key=f"detail_bm_{job['id']}", use_container_width=True):
        if job["id"] in saved:
            tracker.unbookmark(job["id"])
        else:
            tracker.bookmark(job)
        st.rerun()
    if b3.button(tr("compare"), key=f"detail_cmp_{job['id']}", use_container_width=True):
        picks = st.session_state.compare
        if job["id"] not in picks:
            picks = (picks + [job["id"]])[-2:]
        st.session_state.compare = picks
        go("Compare")
    b4.caption(f"{tr('posted')}: {job['posted']} · {tr('demo_data_note')}")

    tab_overview, tab_ats, tab_tailor, tab_prep, tab_apply = st.tabs(
        [tr("description"), tr("ats_score"), tr("tailor"), tr("interview_qs"),
         tr("save_to_tracker")])

    # ---------------- overview ----------------
    with tab_overview:
        st.markdown(f"#### {tr('why_match')}")
        st.markdown(breakdown_html(match["parts"]), unsafe_allow_html=True)
        st.markdown(f"#### {tr('requirements')}")
        st.markdown("**" + tr("skills_matched") + "**")
        st.markdown(" ".join(f'<span class="jm-pill good">{s}</span>' for s in match["matched_skills"]) or "-",
                    unsafe_allow_html=True)
        st.markdown("**" + tr("skills_missing") + "**")
        st.markdown(" ".join(f'<span class="jm-pill bad">{s}</span>' for s in
                             match["missing_required"] + match["missing_nice"]) or "-",
                    unsafe_allow_html=True)
        st.markdown(f"#### {tr('description')}")
        st.write(job["description"])
        st.markdown(f"**{tr('education')}:** {job['education_level']} · "
                    f"**{tr('branch')}:** {', '.join(job.get('branches') or ['-'])}")
        st.caption(f"{tr('apply_official')}: {job['apply_url']}")

    # ---------------- ATS ----------------
    with tab_ats:
        ats = ats_score(job, profile)
        st.markdown(stats_row([
            stat_card(tr("ats_score"), f"{ats['score']:.0f}", ats["band"]),
            stat_card("Keywords", f"{ats['keyword_coverage']:.0f}%", tr("ats_missing")),
            stat_card("Words", str(ats["word_count"]), "resume length"),
        ]), unsafe_allow_html=True)
        st.markdown(f"**{tr('ats_missing')}**")
        st.markdown(" ".join(f'<span class="jm-pill bad">{s}</span>' for s in ats["keyword_missing"])
                    or "—", unsafe_allow_html=True)
        st.markdown("**" + tr("skills_matched") + "**")
        st.markdown(" ".join(f'<span class="jm-pill good">{s}</span>' for s in ats["keyword_hits"])
                    or "—", unsafe_allow_html=True)
        st.markdown(f"#### {tr('ats_fix')}")
        for check in ats["checks"]:
            st.markdown(("✅ " if check["ok"] else "❌ ") + check["label"])
        ctx = {"profile": profile, "prefs": current_prefs(), "jobs": JOBS,
               "memory": MEMORY, "lang": LANG}
        tips = tool_resume_tips({}, ctx)["tips"]
        st.markdown(f"#### {tr('strength_tips')}")
        for tip in tips:
            st.markdown(f"- {tip}")

    # ---------------- tailor ----------------
    with tab_tailor:
        summary_key = f"summary_{job['id']}"
        default_summary = tailored_summary(profile, job, match)
        summary = st.text_area(tr("tailored_summary"), value=st.session_state.get(summary_key, default_summary),
                               height=120, key=summary_key)
        st.caption(tr("skills_matched") + ": " + ", ".join(match["matched_skills"][:8]))

        ach_key = f"ach_{job['id']}"
        new_ach = st.text_input(tr("add_achievement"), key=ach_key)
        if st.button("＋", key=f"addach_{job['id']}"):
            if new_ach.strip():
                st.session_state.extra_ach.append(new_ach.strip())
                st.rerun()
        for a in st.session_state.extra_ach:
            st.caption(f"• {a}")

        pdf = resume_pdf(profile, job, match, st.session_state.extra_ach)
        st.download_button(tr("download_resume"), pdf,
                           file_name=f"Resume_{profile.get('name', 'student').replace(' ', '_')}_{job['company']}.pdf",
                           mime="application/pdf", key=f"dlres_{job['id']}")

        st.divider()
        letter = cover_letter(profile, job, match)
        st.text_area(tr("cover_letter"), value=letter, height=280, key=f"cl_{job['id']}")
        subject, body = email_draft(profile, job)
        st.text_input("Subject", value=subject, key=f"sub_{job['id']}")
        st.text_area(tr("email_draft"), value=body, height=180, key=f"mail_{job['id']}")
        st.download_button(tr("email_draft") + " (.txt)", f"Subject: {subject}\n\n{body}",
                           file_name=f"application_{job['company'].replace(' ', '')}.txt",
                           mime="text/plain", key=f"dlmail_{job['id']}")

    # ---------------- prep ----------------
    with tab_prep:
        plan = gap_plan(job, profile)
        st.markdown(f"#### {tr('gap_plan')}")
        if plan["missing"]:
            st.markdown(" ".join(f'<span class="jm-pill bad">{m["skill"]}</span>' for m in plan["missing"]),
                        unsafe_allow_html=True)
            st.markdown(table_html(
                [tr("skills"), "Priority", tr("week"), tr("tip")],
                [[m["skill"], m["priority"], m["weeks"], m["how"]] for m in plan["missing"]]),
                unsafe_allow_html=True)
        st.markdown(table_html(
            [tr("week"), tr("gap_plan"), "Deliverable"],
            [[f"W{w['week']}", w["focus"], w["deliverable"]] for w in plan["weeks"]]),
            unsafe_allow_html=True)
        st.markdown(f"#### {tr('interview_qs')}")
        for i, q in enumerate(generate_questions(job, profile), 1):
            with st.expander(f"{i}. {q['question']}"):
                st.caption(f"{tr('tip')}: {q['tip']}")
        st.markdown("**STAR skeleton**")
        st.markdown(table_html(["Step", "What to say"],
                               [[k, v] for k, v in answer_skeleton(job).items()]),
                    unsafe_allow_html=True)

    # ---------------- apply / tracker ----------------
    with tab_apply:
        st.link_button(tr("apply_official"), job["apply_url"], use_container_width=False)
        existing = tracker.get(job["id"]) or {}
        status = st.selectbox(tr("status"), tracker.STATUSES,
                              index=tracker.STATUSES.index(existing.get("status", "Applied")),
                              key=f"st_{job['id']}")
        applied = st.date_input(tr("applied_on"), value=date.today(), key=f"ap_{job['id']}")
        notes = st.text_area(tr("notes"), value=existing.get("notes", ""), key=f"nt_{job['id']}")
        if st.button(tr("save_to_tracker"), key=f"save_{job['id']}"):
            tracker.upsert(job, status=status, applied_on=applied.isoformat(), notes=notes)
            st.success(tr("profile_saved"))
        st.caption(f"{tr('deadline')}: {job['deadline']} · {job.get('days_left')} {tr('days_left')}")


# --------------------------------------------------------------------------
# compare
# --------------------------------------------------------------------------
def page_compare() -> None:
    profile = st.session_state.profile
    if not profile:
        page_hero(tr("app_name"), tr("no_resume"))
        st.stop()
    ranked = ranked_all()
    options = [j["id"] for j in ranked]
    if len(options) < 2:
        st.warning(tr("no_results"))
        return
    page_hero(tr("compare_title"), tr("compare_intro"))
    picks = [p for p in st.session_state.compare if p in options] or options[:2]
    while len(picks) < 2:
        picks.append(options[len(picks)])

    def label(jid: str) -> str:
        j = find_job(ranked, jid)
        return f"{j['company']} — {j['title']}"

    c1, c2 = st.columns(2)
    a_id = c1.selectbox(tr("job_a"), options, index=options.index(picks[0]), format_func=label)
    b_id = c2.selectbox(tr("job_b"), options, index=options.index(picks[1]), format_func=label)
    st.session_state.compare = [a_id, b_id]
    ja, jb = find_job(ranked, a_id), find_job(ranked, b_id)

    fields = [
        (tr("match"), lambda j: f"{j['match']['score']:.0f}%"),
        (tr("type"), lambda j: j["type"]),
        (tr("pay"), lambda j: j.get("pay_text", "")),
        (tr("distance"), lambda j: j["match"]["distance_label"]),
        (tr("deadline"), lambda j: f"{j['deadline']} ({j.get('days_left')} {tr('days_left')})"),
        (tr("skills_matched"), lambda j: ", ".join(j["match"]["matched_skills"]) or "-"),
        (tr("skills_missing"), lambda j: ", ".join(j["match"]["missing_required"]) or "-"),
        (tr("education"), lambda j: j["education_level"]),
    ]
    st.markdown(table_html(["Field", label(a_id), label(b_id)],
                           [[f, fa(ja), fa(jb)] for f, fa in fields]),
                unsafe_allow_html=True)

    part_labels = {"skills": "Skills", "education": "Education", "location": "Location",
                   "salary": "Salary", "experience": "Experience"}
    parts = list(part_labels)
    chart = pd.DataFrame({
        f"A · {ja['company']}": [ja["match"]["parts"][p]["score"] for p in parts],
        f"B · {jb['company']}": [jb["match"]["parts"][p]["score"] for p in parts],
    }, index=[part_labels[p] for p in parts])
    st.markdown(f'<div class="jm-eyebrow">{tr("why_match")}</div>', unsafe_allow_html=True)
    st.bar_chart(chart, height=260, stack=False)

    best = ja if ja["match"]["score"] >= jb["match"]["score"] else jb
    st.success(f"{best['company']} — {best['title']}: {best['match']['score']:.0f}% · {best['match']['verdict']}")
    if st.button(tr("view_job"), key="cmp_open"):
        go("Job detail", best["id"])


# --------------------------------------------------------------------------
# chat
# --------------------------------------------------------------------------
def _agent_turn(text: str) -> None:
    profile = st.session_state.profile
    result = run_agent(text, profile, current_prefs(), JOBS, MEMORY, lang=detect_lang(text))
    st.session_state.chat.append({"role": "user", "content": text})
    st.session_state.chat.append({"role": "assistant", "content": result["answer"],
                                  "trace": result["trace"], "planner": result["planner"]})
    st.session_state.memory_notes = MEMORY.notes


def page_chat() -> None:
    profile = st.session_state.profile
    if not profile:
        page_hero(tr("app_name"), tr("no_resume"))
        st.stop()
    if not st.session_state.chat:
        page_hero(tr("chat"), tr("chat_intro"))
    else:
        st.markdown(f'<div class="jm-eyebrow">{tr("chat")}</div>', unsafe_allow_html=True)
    st.caption(tr("planner_llm") if llm_mod.available() else tr("planner_local"))

    auto = qp("ask")
    if auto and not st.session_state.chat:
        _agent_turn(auto)

    for msg in st.session_state.chat:
        with st.chat_message(msg["role"]):
            st.markdown(msg["content"])
            if msg.get("trace"):
                with st.expander(tr("agent_trace"), expanded=True):
                    for step in msg["trace"]:
                        st.markdown(f"`{step['tool']}` → `{json.dumps(step.get('args', {}), ensure_ascii=False)}`")
                        st.caption(step.get("result", "")[:140])

    prompt = st.chat_input(tr("chat_placeholder"))
    if prompt:
        _agent_turn(prompt)
        st.rerun()

    with st.expander(tr("memory")):
        if st.session_state.memory_notes:
            for note in st.session_state.memory_notes:
                st.markdown(f"- {note}")
        else:
            st.caption("—")
        if st.button(tr("clear_chat")):
            st.session_state.chat = []
            st.rerun()


# --------------------------------------------------------------------------
# tracker
# --------------------------------------------------------------------------
def page_tracker() -> None:
    profile = st.session_state.profile
    if not profile:
        page_hero(tr("app_name"), tr("no_resume"))
        st.stop()
    page_hero(tr("tracker"), tr("tracker_intro"))
    summary = tracker.summary()
    st.markdown(stats_row([
        stat_card(tr("total_tracked"), str(summary["total"])),
        stat_card(tr("applied_count"), str(summary["applied"])),
        stat_card(tr("interview_count"), str(summary["interviews"])),
        stat_card(tr("offer_count"), str(summary["offers"])),
        stat_card(tr("closing_soon"), str(summary["closing_soon"])),
    ]), unsafe_allow_html=True)

    rows = tracker.rows()
    if not rows:
        st.info(tr("tracker_empty"))
        return

    ch1, ch2 = st.columns([1, 1.4])
    counts = summary["counts"]
    ch1.markdown("#### " + tr("status"))
    ch1.bar_chart(pd.DataFrame({"status": list(counts), "jobs": list(counts.values())}),
                  x="status", y="jobs", height=260)
    ch2.markdown("#### " + tr("days_left").capitalize())
    dl = pd.DataFrame([{"job": f"{r['company'][:14]} · {r['title'][:18]}",
                        "days": r["days_left"] if r["days_left"] is not None else 0}
                       for r in rows]).sort_values("days")
    ch2.bar_chart(dl, x="job", y="days", height=260)

    st.markdown(table_html(
        ["Role", "Company", tr("status"), tr("applied_on"), tr("deadline"), tr("days_left"), tr("notes")],
        [[r["title"], r["company"], r["status"], r["applied_on"] or "-", r["deadline"] or "-",
          r["days_left"], (r["notes"] or "")[:44]] for r in rows], numeric=(5,)),
        unsafe_allow_html=True)

    st.markdown("#### " + tr("tracker"))
    for r in rows:
        job = find_job(JOBS, r["job_id"]) or {"id": r["job_id"], "company": r["company"],
                                              "title": r["title"], "location": r["location"],
                                              "deadline": r["deadline"]}
        with st.expander(f"{r['company']} — {r['title']}  ·  {r['status']}  ·  "
                         f"{r['days_left']} {tr('days_left')}"):
            new_status = st.selectbox(tr("status"), tracker.STATUSES,
                                      index=tracker.STATUSES.index(r["status"]),
                                      key=f"trk_{r['job_id']}")
            note = st.text_area(tr("notes"), value=r["notes"] or "", key=f"trkn_{r['job_id']}")
            b1, b2, b3 = st.columns(3)
            if b1.button(tr("save_to_tracker"), key=f"trks_{r['job_id']}"):
                tracker.set_status(r["job_id"], new_status)
                tracker.upsert(job, status=new_status, applied_on=r["applied_on"], notes=note)
                st.rerun()
            if b2.button(tr("view_job"), key=f"trkv_{r['job_id']}"):
                go("Job detail", r["job_id"])
            if b3.button(tr("remove"), key=f"trkd_{r['job_id']}"):
                tracker.remove(r["job_id"])
                st.rerun()


# --------------------------------------------------------------------------
# report
# --------------------------------------------------------------------------
def page_report() -> None:
    profile = st.session_state.profile
    if not profile:
        page_hero(tr("app_name"), tr("no_resume"))
        st.stop()
    page_hero(tr("report"), tr("report_blurb"))
    ranked = ranked_all()
    st.markdown(f"#### {tr('match')}")
    st.markdown(table_html(
        ["#", "Role", "Company", "Location", tr("pay"), tr("match"), tr("deadline")],
        [[i, j["title"], j["company"], j["city"], j.get("pay_text"),
          f"{j['match']['score']:.0f}%", j["deadline"]] for i, j in enumerate(ranked[:10], 1)],
        numeric=(0, 5)), unsafe_allow_html=True)

    sel_id = st.session_state.selected_job or (ranked[0]["id"] if ranked else None)
    sel = find_job(ranked, sel_id) if sel_id else None
    if sel:
        ats = ats_score(sel, profile)
        plan = gap_plan(sel, profile)
        qs = generate_questions(sel, profile, limit=6)
        pdf = match_report_pdf(profile, ranked, sel, ats, plan, qs, current_prefs())
        st.download_button(tr("download_report"), pdf,
                           file_name=f"Match_Report_{profile.get('name', 'student').replace(' ', '_')}.pdf",
                           mime="application/pdf")
        st.caption(f"{tr('match')}: {sel['company']} — {sel['title']} · {sel['match']['score']:.0f}%")

    if PROJECT_REPORT.exists():
        st.download_button(tr("report") + " (.pdf)", PROJECT_REPORT.read_bytes(),
                           file_name="JobMatch_AI_Project_Report.pdf", mime="application/pdf")

    with st.expander(tr("resume")):
        st.code(profile_text(profile), language="text")
        st.download_button(tr("download_profile"), json.dumps(
            {k: v for k, v in profile.items() if k != "raw_text"}, indent=2, ensure_ascii=False),
            file_name="jobmatch_profile.json", mime="application/json")


# --------------------------------------------------------------------------
# profile
# --------------------------------------------------------------------------
def page_profile() -> None:
    profile = dict(st.session_state.profile or {})
    page_hero(tr("nav_profile"), tr("profile_intro"))
    meta = st.session_state.get("user_meta") or {}

    with st.container():
        st.markdown(f'<div class="jm-eyebrow">{tr("account")}</div>', unsafe_allow_html=True)
        st.markdown(table_html(
            ["", ""],
            [[tr("signed_in_as"), (meta.get("email") or tr("guest_mode"))],
             ["Name", meta.get("name") or "-"],
             ["Joined", (meta.get("created_at") or "-")[:10]]]),
            unsafe_allow_html=True)

    st.markdown(f'<div class="jm-eyebrow" style="margin-top:18px">{tr("profile")}</div>',
                unsafe_allow_html=True)
    c1, c2 = st.columns(2)
    name = c1.text_input(tr("your_name"), value=profile.get("name", ""), key="pf_name")
    college = c2.text_input(tr("college"), value=profile.get("college", ""), key="pf_college")
    branch = c1.text_input(tr("branch"), value=profile.get("branch") or "", key="pf_branch")
    years = ["1", "2", "3", "4"]
    current_year = str(profile.get("year") or "3")
    year = c2.selectbox(tr("year_of_study"), years,
                        index=years.index(current_year) if current_year in years else 2,
                        key="pf_year")
    cgpa = st.number_input(tr("cgpa"), min_value=0.0, max_value=10.0,
                           value=float(profile.get("cgpa") or 0.0), step=0.01, format="%.2f",
                           key="pf_cgpa")

    known = set(profile.get("skills") or [])
    known |= {s for job in JOBS for s in (job.get("required_skills") or [])}
    known |= {s for job in JOBS for s in (job.get("nice_to_have") or [])}
    skills = st.multiselect(tr("skills"), sorted(known),
                            default=[s for s in (profile.get("skills") or []) if s in known],
                            key="pf_skills")

    st.markdown(f'<div class="jm-eyebrow" style="margin-top:14px">{tr("preferences")}</div>',
                unsafe_allow_html=True)
    p1, p2 = st.columns(2)
    cities = p1.multiselect(tr("preferred_locations"), sorted({j["city"] for j in JOBS}),
                            default=st.session_state.pref_cities, key="pf_cities")
    min_pay = p2.slider(tr("min_pay"), 0, 60000, int(st.session_state.min_pay), step=1000,
                        key="pf_pay")
    max_km = st.slider(tr("max_distance"), 5, 600, int(st.session_state.max_km), step=5,
                       key="pf_km")
    l1, l2 = st.columns(2)
    lang = l1.selectbox(tr("language"), LANGS, index=LANGS.index(LANG),
                        format_func=lambda code: LANG_NAMES[code], key="pf_lang")
    theme = l2.radio(tr("theme"), ["dark", "light"],
                     index=["dark", "light"].index(st.session_state.theme), horizontal=True,
                     format_func=lambda m: tr("theme_dark") if m == "dark" else tr("theme_light"),
                     key="pf_theme")

    if st.button(tr("save_profile"), key="pf_save"):
        merged = dict(profile)
        merged.update({"name": name.strip(), "college": college.strip(),
                       "branch": branch.strip() or None, "year": year,
                       "cgpa": float(cgpa) or None, "skills": skills})
        use_profile(merged, save=True)
        st.session_state.pref_cities = cities
        st.session_state.min_pay = min_pay
        st.session_state.max_km = max_km
        st.session_state.lang = lang
        st.session_state.theme = theme
        st.success(tr("profile_saved"))

    st.markdown(f'<div class="jm-eyebrow" style="margin-top:18px">{tr("recent_activity")}</div>',
                unsafe_allow_html=True)
    activity = store.load_activity()
    if not activity["jobs"] and not activity["searches"]:
        st.caption(tr("no_activity"))
    if activity["jobs"]:
        st.markdown(f"**{tr('recent_jobs')}**")
        for entry in activity["jobs"][:5]:
            row1, row2 = st.columns([4, 1])
            row1.markdown(f"{esc(entry['title'])} · {esc(entry['company'])} "
                          f"<span style='color:var(--muted);font-size:.78rem'>· {esc(entry['ts'])}</span>",
                          unsafe_allow_html=True)
            if row2.button(tr("view_job"), key=f"act_{entry['id']}", use_container_width=True):
                go("Job detail", entry["id"])
    if activity["searches"]:
        st.markdown(f"**{tr('recent_searches')}**")
        st.markdown(chip_line([s["q"] for s in activity["searches"]], "accent"), unsafe_allow_html=True)
    if activity["jobs"] or activity["searches"]:
        if st.button(tr("clear"), key="act_clear"):
            store.clear_activity()
            st.rerun()


# --------------------------------------------------------------------------
# about
# --------------------------------------------------------------------------
FEATURES = [
    "PDF upload + auto parse", "Structured profile", "ATS score /100", "Missing keywords",
    "Resume strength tips", "Save / load profile", "Demo resume mode", "Match score %",
    "Why-this-match breakdown", "Filters (location, pay, type)", "Search + sort",
    "Job detail card + official link", "Compare two jobs", "Bookmarks", "Skill gap per job",
    "4-week learning roadmap", "Interview questions + tips", "Cover letter generator",
    "Application email draft", "Application tracker", "Deadline countdown",
    "Dashboard charts", "Full report PDF export", "Chat assistant", "Chat memory",
    "5-language UI", "Dark / light theme",
]


def page_about() -> None:
    page_hero(tr("about"), tr("credit"))
    c1, c2 = st.columns([1.15, 1])
    with c1:
        st.markdown(f"#### {tr('how_agent')}")
        st.markdown(
            "- **Tools**: the chat calls the same functions as the UI "
            "(`search_jobs`, `top_matches`, `skill_gap`, `ats_check`, `cover_letter`, `interview_questions`).\n"
            "- **Memory**: parsed resume, stated preferences and notes persist in `.jobmatch/`.\n"
            "- **Loop**: the planner picks a tool, reads the result, then answers from it. "
            "With an API key it is an LLM tool-calling loop; without one a deterministic planner "
            "uses the same tools, so the app never needs the internet.\n"
            "- **Grounding**: every number comes from the dataset and the resume, never from the model."
        )
        st.markdown(f"#### {tr('tech_stack')}")
        st.markdown("Python 3 · Streamlit · pypdf · ReportLab · pandas · SQLite · "
                    "custom CSS · optional OpenAI-compatible LLM")
        st.markdown("#### 27 features")
        cols = st.columns(3)
        for i, feat in enumerate(FEATURES):
            cols[i % 3].markdown(f"`{i + 1:02d}` {feat}")
    with c2:
        st.markdown("#### Architecture")
        st.code(
            "app.py  (Streamlit UI, 7 pages)\n"
            "  |\n"
            "  +-- jobmatch/resume_parser.py   PDF -> profile\n"
            "  +-- jobmatch/skills.py          taxonomy + learning paths\n"
            "  +-- jobmatch/matcher.py         match score, ATS, gap plan\n"
            "  +-- jobmatch/interview.py       questions + tips\n"
            "  +-- jobmatch/tailoring.py       resume/letter/report PDFs\n"
            "  +-- jobmatch/agent.py           tools + memory + loop\n"
            "  +-- jobmatch/llm.py             optional LLM planner\n"
            "  +-- jobmatch/tracker.py         SQLite application tracker\n"
            "  +-- jobmatch/i18n.py            5 languages\n"
            "  +-- jobmatch/ui.py              theme + cards\n"
            "  +-- jobmatch/data/jobs.json     42 demo postings",
            language="text")
        st.markdown("#### Notes")
        st.caption(tr("disclaimer"))
        st.caption("Voice input (Web Speech API) is planned for v2 - browser support was not "
                   "reliable enough to ship tonight.")


# --------------------------------------------------------------------------
# main
# --------------------------------------------------------------------------
def seed_demo_tracker() -> None:
    """Give the tracker page something real to show in demo mode."""
    if tracker.summary()["total"]:
        return
    seeds = [("j004", "Applied", "2026-12-18", "Applied through the Sanmina careers page"),
             ("j006", "Interview", "2026-12-16", "First round scheduled"),
             ("j012", "Applied", "2026-12-19", "Resume tailored for automotive firmware"),
             ("j026", "Interested", None, "Needs a PCB portfolio link")]
    for jid, status, applied, note in seeds:
        job = find_job(JOBS, jid)
        if job:
            tracker.upsert(job, status=status, applied_on=applied, notes=note)


if qp("demo") == "1":
    if not st.session_state.profile:
        load_demo_profile()
    seed_demo_tracker()

topbar()
if st.session_state.flash:
    st.success(st.session_state.flash)
    st.session_state.flash = ""

# The React interface (single-file build) is the app. `?ui=classic` keeps the older
# Streamlit pages reachable as a fallback if anything in the iframe misbehaves.
if _SPA:
    from jobmatch import spa as spa_ui
    st.session_state.flash = ""
    if not st.session_state.get("profile"):
        load_demo_profile()
    spa_ui.render()
    st.stop()

PAGE = st.session_state.nav
if PAGE == "Matches":
    page_matches()
elif PAGE == "Job detail":
    page_job_detail()
elif PAGE == "Compare":
    page_compare()
elif PAGE == "Chat":
    page_chat()
elif PAGE == "Tracker":
    page_tracker()
elif PAGE == "Report":
    page_report()
elif PAGE == "Profile":
    page_profile()
else:
    page_about()

footer(tr("credit") + " · JobMatch AI Agent v1.0")
