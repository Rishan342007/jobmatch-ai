"""Build the one-page (two-page max) project report PDF for submission.

    python scripts/make_report.py
"""

from __future__ import annotations

import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table,
                                TableStyle)

from jobmatch.jobs import load_jobs
from jobmatch.matcher import ats_score, rank_jobs
from jobmatch.resume_parser import parse_resume, profile_completeness

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "JobMatch_AI_Project_Report.pdf"

ACCENT = colors.HexColor("#4C3AE3")
INK = colors.HexColor("#161B26")
MUTED = colors.HexColor("#5B6478")
LINE = colors.HexColor("#DCE0EA")

base = getSampleStyleSheet()
H1 = ParagraphStyle("H1", parent=base["Title"], fontName="Helvetica-Bold", fontSize=16, leading=19,
                    alignment=TA_LEFT, textColor=INK, spaceAfter=2)
SUB = ParagraphStyle("SUB", parent=base["Normal"], fontName="Helvetica", fontSize=9, leading=12,
                     textColor=MUTED, spaceAfter=8)
H2 = ParagraphStyle("H2", parent=base["Heading2"], fontName="Helvetica-Bold", fontSize=10.5,
                    leading=13, textColor=ACCENT, spaceBefore=8, spaceAfter=3)
BODY = ParagraphStyle("BODY", parent=base["Normal"], fontName="Helvetica", fontSize=9, leading=12.2,
                      textColor=INK)
SMALL = ParagraphStyle("SMALL", parent=BODY, fontSize=8.2, leading=10.6, textColor=MUTED)
BUL = ParagraphStyle("BUL", parent=BODY, leftIndent=10, bulletIndent=1, fontSize=8.8, leading=11.8)

FEATURES = [
    "Resume PDF upload + auto parse", "Structured profile extraction", "ATS score out of 100",
    "Missing-keyword highlight", "Resume strength tips", "Save / load profile",
    "Sample resume demo mode", "Match score percentage", "Why-this-match breakdown",
    "Filters: location, salary, type", "Search + sort by match", "Job detail + official apply link",
    "Compare two jobs side by side", "Bookmark jobs", "Skill gap list per job",
    "Week-wise learning roadmap", "Interview questions + tips", "Cover letter generator",
    "Application email draft", "Application tracker", "Deadline countdown",
    "Dashboard charts", "Full report PDF export", "Chat assistant with tools",
    "Chat memory", "Five-language UI", "Dark / light theme",
]


def table(rows, widths, header=True, fs=8.2):
    t = Table(rows, colWidths=widths, hAlign="LEFT")
    style = [
        ("FONTNAME", (0, 0), (-1, -1), "Helvetica"),
        ("FONTSIZE", (0, 0), (-1, -1), fs),
        ("TEXTCOLOR", (0, 0), (-1, -1), INK),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 2.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5),
        ("LEFTPADDING", (0, 0), (-1, -1), 4),
        ("LINEBELOW", (0, 0), (-1, -1), 0.3, LINE),
    ]
    if header:
        style += [("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#EDEAFF")),
                  ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold")]
    t.setStyle(TableStyle(style))
    return t


def build() -> Path:
    OUT.parent.mkdir(parents=True, exist_ok=True)

    profile = parse_resume((ROOT / "samples" / "sample_resume.pdf").read_bytes(), "sample_resume.pdf")
    jobs = load_jobs()
    prefs = {"home": "Chengalpattu", "cities": [], "min_pay": 0, "max_km": 600}
    ranked = rank_jobs(jobs, profile, prefs)
    top = ranked[0]
    ats = ats_score(top, profile)
    completeness = profile_completeness(profile)

    doc = SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=15 * mm, rightMargin=15 * mm,
                            topMargin=13 * mm, bottomMargin=12 * mm,
                            title="JobMatch AI Agent - Project Report")
    story = [
        Paragraph("JobMatch AI Agent", H1),
        Paragraph("An agentic job-matching assistant that reads a resume and works the whole "
                  "application pipeline", SUB),
        Paragraph("Rishan N &nbsp;·&nbsp; Roll No 2117240040122 &nbsp;·&nbsp; B.E. Electronics and "
                  "Communication Engineering &nbsp;·&nbsp; Rajalakshmi Institute of Technology "
                  f"&nbsp;·&nbsp; {date.today().strftime('%d %B %Y')}", SMALL),
        Spacer(1, 6),
    ]

    story.append(Paragraph("1. Problem", H2))
    story.append(Paragraph(
        "Engineering students apply to dozens of postings with one generic resume, and most of that "
        "effort is wasted: the resume is not matched to the posting, the ATS keywords are missing, the "
        "skill gap is never named, and deadlines are tracked in the head. Existing job portals rank "
        "postings for advertisers, not for a specific student's resume, and they do not tell the student "
        "what to learn next.", BODY))

    story.append(Paragraph("2. Objective", H2))
    story.append(Paragraph(
        "Build a single offline application that (a) parses a resume PDF into structured data, "
        "(b) scores every job against that resume with an explainable breakdown, (c) converts the score "
        "into an action plan - what to learn, what to write, what to say in the interview - and "
        "(d) tracks each application to its deadline. The system must run with no paid API and no "
        "internet connection, and must be honest about what it cannot verify.", BODY))

    story.append(Paragraph("3. Architecture", H2))
    story.append(table([
        ["Layer", "Module", "Responsibility"],
        ["UI", "app.py", "8 Streamlit pages, custom CSS, 5-language labels, dark/light themes"],
        ["Input", "resume_parser.py", "PDF to text (pdfplumber, pypdf fallback) to structured profile"],
        ["Domain", "skills.py, jobs.py", "Skill taxonomy with free learning paths; 42-posting demo dataset with geo distance"],
        ["Reasoning", "matcher.py", "Match score (5 weighted components), ATS score, 4-week gap plan"],
        ["Generation", "interview.py, tailoring.py", "Interview questions with tips; tailored resume, cover letter, email, report PDFs"],
        ["Agent", "agent.py, llm.py", "Tool registry, memory, planning loop; optional LLM planner"],
        ["State", "tracker.py, i18n.py", "SQLite application tracker and bookmarks; five-language strings"],
    ], [22 * mm, 42 * mm, 116 * mm]))

    story.append(Paragraph("4. How the matching works", H2))
    story.append(Paragraph(
        "<b>Match score</b> = 0.45 x skills + 0.15 x education + 0.15 x location + 0.10 x salary + "
        "0.15 x experience. Skill coverage is weighted, so soft skills count half of a technical skill; "
        "postings that list fewer than three requirements are discounted because they are weak evidence "
        "of fit. Education penalises both under-qualification and over-qualification. Location uses "
        "straight-line distance from the student's home base.", BODY))
    story.append(Paragraph(
        "<b>ATS score</b> = 0.60 x keyword coverage of the posting's skills + 0.40 x format checks "
        "(email, phone, link, skills section, education, projects, achievements, measurable numbers, "
        "length, readable text layer). Each failed check is listed with a fix.", BODY))

    story.append(Paragraph("5. Features (27 in v1, plus accounts, profile, notifications)", H2))
    rows, cols = [], 3
    for i in range(0, len(FEATURES), cols):
        chunk = FEATURES[i:i + cols]
        rows.append([f"{i + j + 1}. {name}" for j, name in enumerate(chunk)])
    story.append(table(rows, [60 * mm] * 3, header=False, fs=7.6))

    story.append(Paragraph("6. Accounts and per-user data", H2))
    story.append(Paragraph(
        "The app opens on a sign-in screen with three ways in: log in, sign up, or continue as guest. "
        "Passwords are never stored. Each account keeps a random 16-byte salt and a "
        "<font face='Courier'>hashlib.pbkdf2_hmac(sha256, password, salt, 200000)</font> digest, "
        "using only the Python standard library, so there is no new dependency and no plaintext on disk. "
        "A login is remembered with a random session token checked against a sessions table, so a page "
        "refresh does not sign the user out, and logging out deletes the token.", BODY))
    story.append(Paragraph(
        "Every account owns a folder, <font face='Courier'>.jobmatch/users/&lt;id&gt;/</font>, holding the "
        "profile, the agent memory, the tracker database and the recent-activity log. Two accounts on one "
        "machine therefore cannot see each other's bookmarks or applications. Guest mode uses the same "
        "code path with the user id <font face='Courier'>guest</font>, so a first-time visitor is never "
        "blocked by a login wall. Bookmarks, tracker rows and chat memory are all keyed to the signed-in "
        "user.", BODY))

    story.append(Paragraph("7. Tech stack", H2))
    story.append(Paragraph(
        "Python 3.10 · Streamlit (UI) · pypdf and pdfplumber (parsing) · ReportLab (PDF generation) · "
        "pandas (tables and charts) · SQLite (tracker, standard library) · custom CSS (theme) · "
        "optional OpenAI-compatible LLM for planning. No paid service is required at any point.", BODY))

    results_block = []
    results_block.append(Paragraph("8. Results (demo run, 21 December 2026)", H2))
    results_block.append(table([
        ["Measure", "Value"],
        ["Demo resume parsed", f"{len(profile['skills'])} skills, CGPA {profile['cgpa']}, "
                               f"branch {profile['branch']}, {completeness}% profile completeness"],
        ["Postings scored", f"{len(jobs)} across 28 companies"],
        ["Top match", f"{top['company']} - {top['title']} at {top['match']['score']:.1f}%"],
        ["Score spread", f"median {ranked[len(ranked) // 2]['match']['score']:.1f}%, "
                         f"lowest {ranked[-1]['match']['score']:.1f}%"],
        ["ATS score for the top match", f"{ats['score']:.1f}/100 ({ats['band']})"],
        ["Generated documents", "Tailored resume PDF, match report PDF, cover letter, application email"],
        ["Accounts", "Signup, login, logout, guest mode verified; salted PBKDF2, no plaintext"],
        ["Isolation check", "Two accounts, one machine: 1 tracker row vs 0"],
        ["Pages", "8: Matches, Job detail, Compare, Chat, Tracker, Report, Profile, About"],
    ], [58 * mm, 122 * mm]))
    story.append(KeepTogether(results_block))
    story.append(Paragraph(
        "All nine screenshots in the repository were captured from the running application; none are "
        "mock-ups. The app was verified to start with only "
        "<font face='Courier'>pip install -r requirements.txt</font> and no API key, and it runs offline. "
        "Deployment to Streamlit Community Cloud is documented step by step in "
        "<font face='Courier'>docs/DEPLOY.md</font>.", SMALL))

    story.append(Paragraph("9. How to run", H2))
    story.append(Paragraph(
        "1. <font face='Courier'>pip install -r requirements.txt</font><br/>"
        "2. <font face='Courier'>streamlit run app.py</font><br/>"
        "3. Sign up with any email, or press <b>Continue as guest</b>.<br/>"
        "4. Click <b>Load demo resume</b> in the sidebar (or open <font face='Courier'>?demo=1</font>) "
        "and the whole pipeline runs on the bundled sample resume.", BODY))

    story.append(Paragraph("10. Limitations and future scope", H2))
    story.append(Paragraph(
        "The job dataset is demo data; roles, pay and dates are samples, and every apply link points at a "
        "real company careers page that must be checked for the live vacancy. Resume parsing is "
        "heuristic, so scanned PDFs need OCR, which is not bundled. The match score ranks postings, it "
        "does not predict an offer. Voice input was left out of v1 because browser speech recognition "
        "was not reliable enough to ship. Future work: live job feeds through official APIs, OCR "
        "fallback, voice input, and a native chat component. Accounts and data live in SQLite and JSON files "
        "on the host; on the free cloud tier a container restart can clear them, which is acceptable for a "
        "demo and would be solved by pointing the same storage layer at Postgres.", BODY))

    story.append(Spacer(1, 8))
    story.append(Paragraph("Built by Rishan N — Roll No 2117240040122 · JobMatch AI Agent v1.0", SMALL))

    doc.build(story)
    return OUT


if __name__ == "__main__":
    print("wrote", build())
