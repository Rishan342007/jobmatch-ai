"""Tailored resume, cover letter, application email and PDF exports."""

from __future__ import annotations

import io
from datetime import date

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table,
                                TableStyle)

ACCENT = colors.HexColor("#4C3AE3")
INK = colors.HexColor("#1B1F2A")
MUTED = colors.HexColor("#5B6478")
LINE = colors.HexColor("#D8DCE6")


def _styles():
    base = getSampleStyleSheet()
    return {
        "h1": ParagraphStyle("h1", parent=base["Title"], fontName="Helvetica-Bold", fontSize=20,
                             leading=23, textColor=INK, spaceAfter=2, alignment=TA_LEFT),
        "role": ParagraphStyle("role", parent=base["Normal"], fontName="Helvetica", fontSize=10.5,
                               leading=14, textColor=MUTED, spaceAfter=6),
        "h2": ParagraphStyle("h2", parent=base["Heading2"], fontName="Helvetica-Bold", fontSize=10.5,
                             leading=13, textColor=ACCENT, spaceBefore=9, spaceAfter=3),
        "body": ParagraphStyle("body", parent=base["Normal"], fontName="Helvetica", fontSize=9.5,
                               leading=13.2, textColor=INK),
        "small": ParagraphStyle("small", parent=base["Normal"], fontName="Helvetica", fontSize=8.2,
                                leading=11, textColor=MUTED),
        "bullet": ParagraphStyle("bullet", parent=base["Normal"], fontName="Helvetica", fontSize=9.2,
                                 leading=12.6, textColor=INK, leftIndent=9, bulletIndent=1),
    }


def _kv_table(rows, widths, header=True):
    table = Table(rows, colWidths=widths, hAlign="LEFT")
    style = [
        ("FONTNAME", (0, 0), (-1, -1), "Helvetica"),
        ("FONTSIZE", (0, 0), (-1, -1), 8.4),
        ("TEXTCOLOR", (0, 0), (-1, -1), INK),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ("LINEBELOW", (0, 0), (-1, -2), 0.4, LINE),
    ]
    if header:
        style += [("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#EEEBFF")),
                  ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold")]
    table.setStyle(TableStyle(style))
    return table


# --------------------------------------------------------------------------
# Text builders
# --------------------------------------------------------------------------

def candidate_bits(profile: dict) -> dict:
    name = profile.get("name") or "Your Name"
    branch = profile.get("branch") or "ECE"
    level = profile.get("level") or "UG"
    level_label = {"UG": "undergraduate", "PG": "postgraduate", "Diploma": "diploma",
                   "12th": "higher-secondary", "10th": "school"}.get(level, "undergraduate")
    college = profile.get("college") or "Rajalakshmi Institute of Technology"
    cgpa = profile.get("cgpa")
    return {"name": name, "branch": branch, "level": level, "level_label": level_label,
            "college": college, "cgpa": cgpa}


BRANCH_LABEL = {"ECE": "Electronics and Communication Engineering",
                "EEE": "Electrical and Electronics Engineering",
                "CSE": "Computer Science and Engineering",
                "AI&DS": "AI and Data Science", "MECH": "Mechanical Engineering",
                "CIVIL": "Civil Engineering"}


def branch_txt(profile: dict) -> str:
    b = candidate_bits(profile)
    return BRANCH_LABEL.get(b["branch"], b["branch"])


def tailored_summary(profile: dict, job: dict, match: dict) -> str:
    b = candidate_bits(profile)
    top = match.get("matched_skills", [])[:4]
    skills_txt = ", ".join(top) if top else "the fundamentals listed in this posting"
    cgpa_txt = f" (CGPA {b['cgpa']:g})" if b.get("cgpa") else ""
    branch_label = branch_txt(profile)
    return (
        f"{b['level_label'].capitalize()} {branch_label} student{cgpa_txt} with hands-on work in {skills_txt}. "
        f"Targeting the {job['title']} role at {job['company']}: the posting's core requirements map to "
        f"projects I have already built and tested, and the gaps I am closing are "
        f"{', '.join(match.get('missing_required', [])[:2]) or 'documented in the attached learning plan'}. "
        f"Looking for a team where I can own a small module end-to-end and learn from review."
    )


def skill_lines(profile: dict, job: dict, match: dict) -> list[str]:
    """Skills grouped by category, matched-first so an ATS sees them early."""
    from .skills import SKILLS

    have = [s for s in profile.get("skills", []) if s in SKILLS]
    priority = [s for s in match.get("matched_skills", []) if s in have]
    rest = [s for s in have if s not in priority]
    grouped: dict[str, list[str]] = {}
    for skill in priority + rest:
        grouped.setdefault(SKILLS[skill]["category"], []).append(skill)
    order = ["Programming", "Embedded", "Electronics", "VLSI", "Web", "Data", "AI", "Cloud",
             "Tools", "QA", "Process", "CS Core", "Industrial", "Mechanical", "Soft"]
    lines = []
    for cat in order + [c for c in grouped if c not in order]:
        if cat in grouped:
            lines.append(f"<b>{cat}:</b> " + ", ".join(grouped[cat]))
    return lines


def cover_letter(profile: dict, job: dict, match: dict) -> str:
    b = candidate_bits(profile)
    contact = " | ".join(x for x in [profile.get("phone"), profile.get("email"),
                                     (profile.get("links") or {}).get("linkedin")] if x)
    matched = match.get("matched_skills", [])[:3]
    proof = ""
    projects = profile.get("projects") or []
    if projects:
        proof = f" In my project work I {projects[0][0].lower() + projects[0][1:]}" if len(projects[0]) > 3 else ""
        proof = proof.rstrip(".") + "."
    lines = [
        f"{b['name']}",
        contact,
        "",
        date.today().strftime("%d %B %Y"),
        "",
        f"Hiring Team, {job['company']}",
        f"Re: Application for {job['title']} ({job['location']})",
        "",
        f"Dear Hiring Team,",
        "",
        f"I am an {b['level_label']} {branch_txt(profile)} student at {b['college']}"
        + (f" with a CGPA of {b['cgpa']:g}" if b.get("cgpa") else "")
        + f", writing to apply for the {job['title']} role at {job['company']}.",
        "",
        f"The posting asks for {', '.join(job.get('required_skills', [])[:3])}. "
        f"I have worked with {', '.join(matched) if matched else 'the fundamentals of this area'} on course "
        f"and personal projects, including the work listed on my resume.{proof}",
        "",
        f"What draws me to {job['company']} is the chance to work on real {job['type'].lower()} problems in "
        f"{job['location'].split(',')[0]} with a team that reviews code and hardware properly. "
        f"I am comfortable learning a new toolchain quickly, and I keep notes and test results as I go.",
        "",
        "My resume is attached, and I am available for an interview at short notice. "
        "Thank you for your time and consideration.",
        "",
        "Sincerely,",
        b["name"],
        contact,
    ]
    return "\n".join(lines)


def email_draft(profile: dict, job: dict) -> tuple[str, str]:
    b = candidate_bits(profile)
    subject = f"Application for {job['title']} - {b['name']}"
    body = "\n".join([
        "Dear Hiring Team,",
        "",
        f"I would like to apply for the {job['title']} position at {job['company']} ({job['location']}).",
        "",
        f"I am an {b['level_label']} {branch_txt(profile)} student at {b['college']}"
        + (f", CGPA {b['cgpa']:g}" if b.get("cgpa") else "")
        + f". My resume is attached; it covers the skills the posting asks for"
        f" ({', '.join(job.get('required_skills', [])[:3])}) and the projects where I used them.",
        "",
        "I am available to join as per your schedule and happy to attend an interview or a technical round.",
        "",
        "Thank you,",
        b["name"],
        profile.get("phone", ""),
        profile.get("email", ""),
        (profile.get("links") or {}).get("linkedin", ""),
    ])
    return subject, body


# --------------------------------------------------------------------------
# PDF: tailored resume
# --------------------------------------------------------------------------

def resume_pdf(profile: dict, job: dict | None = None, match: dict | None = None,
               extra_achievements: list[str] | None = None) -> bytes:
    st = _styles()
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=16 * mm, rightMargin=16 * mm,
                            topMargin=14 * mm, bottomMargin=12 * mm,
                            title=f"Resume - {profile.get('name', '')}")
    story = []
    b = candidate_bits(profile)
    contact = " | ".join(x for x in [profile.get("phone"), profile.get("email"),
                                     (profile.get("links") or {}).get("linkedin"),
                                     (profile.get("links") or {}).get("github")] if x)

    story.append(Paragraph(b["name"], st["h1"]))
    if job:
        story.append(Paragraph(f"Tailored for: {job['title']} - {job['company']}", st["role"]))
    if contact:
        story.append(Paragraph(contact, st["small"]))
    story.append(Spacer(1, 4))

    if job and match:
        story.append(Paragraph("PROFILE", st["h2"]))
        story.append(Paragraph(tailored_summary(profile, job, match), st["body"]))
    elif profile.get("summary"):
        story.append(Paragraph("PROFILE", st["h2"]))
        story.append(Paragraph(profile["summary"], st["body"]))

    skill_lines_out = skill_lines(profile, job or {}, match or {})
    if skill_lines_out:
        story.append(Paragraph("TECHNICAL SKILLS", st["h2"]))
        for line in skill_lines_out:
            story.append(Paragraph(line, st["body"]))

    if profile.get("education"):
        story.append(Paragraph("EDUCATION", st["h2"]))
        for line in profile["education"]:
            story.append(Paragraph(line, st["bullet"], bulletText="–"))

    if profile.get("experience"):
        story.append(Paragraph("EXPERIENCE / INTERNSHIP", st["h2"]))
        for line in profile["experience"]:
            story.append(Paragraph(line, st["bullet"], bulletText="–"))

    if profile.get("projects"):
        story.append(Paragraph("PROJECTS", st["h2"]))
        for line in profile["projects"]:
            story.append(Paragraph(line, st["bullet"], bulletText="–"))

    achievements = list(profile.get("achievements") or []) + list(extra_achievements or [])
    if achievements:
        story.append(Paragraph("ACHIEVEMENTS", st["h2"]))
        for line in achievements:
            story.append(Paragraph(line, st["bullet"], bulletText="–"))

    story.append(Spacer(1, 6))
    story.append(Paragraph("Prepared with JobMatch AI Agent - verify every line before sending.",
                           st["small"]))
    doc.build(story)
    return buf.getvalue()


# --------------------------------------------------------------------------
# PDF: match report
# --------------------------------------------------------------------------

def match_report_pdf(profile: dict, ranked: list[dict], selected: dict | None,
                     ats: dict | None, plan: dict | None, questions: list[dict] | None,
                     prefs: dict | None = None) -> bytes:
    st = _styles()
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=15 * mm, rightMargin=15 * mm,
                            topMargin=14 * mm, bottomMargin=12 * mm,
                            title="JobMatch AI - Match Report")
    story = []
    b = candidate_bits(profile)
    prefs = prefs or {}

    story.append(Paragraph("JobMatch AI Agent - Match Report", st["h1"]))
    story.append(Paragraph(
        f"{b['name']} &nbsp;|&nbsp; Roll No 2117240040122 &nbsp;|&nbsp; {date.today().strftime('%d %B %Y')}",
        st["role"]))
    story.append(Paragraph(
        f"Resume: {profile.get('filename', 'resume.pdf')} &nbsp;|&nbsp; "
        f"Skills detected: {len(profile.get('skills', []))} &nbsp;|&nbsp; "
        f"Jobs scanned: {len(ranked)} &nbsp;|&nbsp; Home base: {prefs.get('home', 'Chengalpattu')}",
        st["small"]))
    story.append(Spacer(1, 8))

    story.append(Paragraph("Top matches", st["h2"]))
    rows = [["#", "Role", "Company", "Location", "Pay", "Match", "Last date"]]
    for i, job in enumerate(ranked[:6], 1):
        rows.append([str(i), job["title"][:38], job["company"][:20], job["city"],
                     job.get("pay_text", ""), f"{job['match']['score']:.0f}%",
                     job.get("deadline", "-")])
    story.append(_kv_table(rows, [8 * mm, 52 * mm, 32 * mm, 26 * mm, 30 * mm, 14 * mm, 20 * mm]))

    if selected:
        m = selected["match"]
        story.append(Paragraph(f"Selected job: {selected['title']} - {selected['company']}", st["h2"]))
        story.append(Paragraph(selected.get("description", ""), st["body"]))
        story.append(Spacer(1, 4))
        rows = [["Component", "Score", "Weight", "Why"]]
        for name, part in m["parts"].items():
            rows.append([name.title(), f"{part['score']:.0f}/100", f"{part['weight']}%", part["note"][:80]])
        rows.append(["TOTAL", f"{m['score']:.1f}%", "100%", m["verdict"]])
        story.append(_kv_table(rows, [26 * mm, 20 * mm, 16 * mm, 110 * mm]))

        story.append(Paragraph("Skills", st["h2"]))
        story.append(Paragraph(
            f"<b>Matched:</b> {', '.join(m['matched_skills']) or 'none yet'}<br/>"
            f"<b>Missing (required):</b> {', '.join(m['missing_required']) or 'none'}<br/>"
            f"<b>Missing (nice to have):</b> {', '.join(m['missing_nice']) or 'none'}", st["body"]))

        if ats:
            story.append(Paragraph(f"ATS score: {ats['score']:.0f}/100 - {ats['band']}", st["h2"]))
            story.append(Paragraph(
                f"Keyword coverage {ats['keyword_coverage']:.0f}%. "
                f"Missing keywords: {', '.join(ats['keyword_missing']) or 'none'}. "
                f"Word count {ats['word_count']}.", st["body"]))
            failed = [c["label"] for c in ats["checks"] if not c["ok"]]
            if failed:
                story.append(Paragraph("Fix these first: " + "; ".join(failed), st["small"]))

    if plan:
        story.append(Paragraph("Skill-gap roadmap (4 weeks)", st["h2"]))
        rows = [["Week", "Focus", "Deliverable"]]
        for w in plan["weeks"]:
            rows.append([f"Week {w['week']}", w["focus"][:60], w["deliverable"][:70]])
        story.append(_kv_table(rows, [18 * mm, 70 * mm, 84 * mm]))

    if questions:
        story.append(Paragraph("Interview preparation", st["h2"]))
        for i, q in enumerate(questions[:6], 1):
            story.append(Paragraph(f"<b>{i}. {q['question']}</b><br/>{q['tip']}", st["body"]))
            story.append(Spacer(1, 2))

    story.append(Spacer(1, 8))
    story.append(Paragraph(
        "Generated by JobMatch AI Agent - a resume-driven matching agent built by Rishan N "
        "(Roll No 2117240040122). Job rows are demo data; always confirm the vacancy and last date "
        "on the company's official careers page before applying.", st["small"]))
    doc.build(story)
    return buf.getvalue()


def profile_text(profile: dict) -> str:
    """Plain-text profile block used by the chat agent and the README demo."""
    lines = [
        f"Name: {profile.get('name') or '-'}",
        f"Email: {profile.get('email') or '-'}",
        f"Phone: {profile.get('phone') or '-'}",
        f"Level: {profile.get('level') or '-'} / Branch: {profile.get('branch') or '-'}",
        f"CGPA: {profile.get('cgpa') or '-'}",
        f"College: {profile.get('college') or '-'}",
        f"Skills ({len(profile.get('skills', []))}): {', '.join(profile.get('skills', []))}",
        f"Projects: {len(profile.get('projects', []))}",
    ]
    return "\n".join(lines)
