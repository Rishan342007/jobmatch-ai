"""Resume parsing: PDF -> raw text -> structured profile.

Two stages so a failure is visible instead of silent:
1. extract_text()  : pypdf, falling back to pdfplumber when available.
2. parse_resume()  : regex + section splitting + the shared skill taxonomy.

If the PDF is a scan (no text layer) we say so; the UI then offers the manual
edit form rather than pretending the resume was read.
"""

from __future__ import annotations

import io
import re
from datetime import date

from .skills import ALIAS_TO_SKILL

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
PHONE_RE = re.compile(r"\+?\d[\d\s\-().]{8,18}\d")


def find_phone(text: str) -> str:
    """First plausible Indian phone number (mobile or landline) in the text."""
    patterns = [
        r"(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}",      # mobile, with or without +91
        r"\(?0?\d{2,5}\)?[\s-]\d{3,4}[\s-]?\d{4}",     # landline with STD code
    ]
    for pattern in patterns:
        for match in re.finditer(pattern, text):
            raw = match.group(0).strip(" -.()")
            if 10 <= len(re.sub(r"\D", "", raw)) <= 13:
                return raw
    return ""


LINKEDIN_RE = re.compile(r"(?:https?://)?(?:www\.)?linkedin\.com/[A-Za-z0-9\-_/%.]+", re.I)
GITHUB_RE = re.compile(r"(?:https?://)?(?:www\.)?github\.com/[A-Za-z0-9\-_/%.]+", re.I)
CGPA_RE = re.compile(r"(?:cgpa|gpa|percentage|marks?)\s*[:\-–]?\s*([0-9]{1,2}(?:\.[0-9]{1,2})?)\s*(?:/\s*10)?", re.I)

SECTION_ALIASES = {
    "summary": ["summary", "objective", "profile", "about me", "career objective"],
    "education": ["education", "academic", "academics", "qualification", "educational qualification"],
    "skills": ["skills", "technical skills", "key skills", "core competencies", "technologies",
               "tools and technologies", "skill set"],
    "projects": ["projects", "academic projects", "personal projects", "major projects"],
    "experience": ["experience", "work experience", "internship", "internships", "employment",
                   "industrial training", "training", "work history"],
    "achievements": ["achievements", "awards", "honors", "honours", "accomplishments",
                     "extra curricular", "extracurricular", "activities", "certifications",
                     "certification", "certificates"],
    "languages": ["languages", "languages known"],
    "personal": ["personal details", "declaration", "references"],
}

DEGREE_PATTERNS = [
    (r"ph\.?d|doctorate", "PhD"),
    (r"m\.?tech|m\.?e\.?\b|master of (engineering|technology)|mba|m\.?sc", "PG"),
    (r"b\.?tech|b\.?e\.?\b|bachelor of (engineering|technology)|b\.?sc|bca|b\.?com", "UG"),
    (r"diploma|polytechnic", "Diploma"),
    (r"12th|hsc|higher secondary|senior secondary|puc", "12th"),
    (r"10th|sslc|matriculation|secondary school", "10th"),
]
LEVEL_RANK = {"10th": 1, "12th": 2, "Diploma": 3, "UG": 4, "PG": 5, "PhD": 6, None: 0}

BRANCH_KEYWORDS = {
    "ECE": ["electronics and communication", "electronics & communication", "ece", "electronics and instrumentation"],
    "EEE": ["electrical and electronics", "electrical & electronics", "eee", "electrical engineering"],
    "CSE": ["computer science", "cse", "information technology", "it department", "software engineering"],
    "MECH": ["mechanical engineering", "mech", "automobile"],
    "CIVIL": ["civil engineering"],
    "AI&DS": ["artificial intelligence", "ai and data science", "data science", "ai&ds"],
}


def extract_text(data: bytes) -> tuple[str, str]:
    """Return (text, engine). Empty text means the PDF had no text layer.

    pdfplumber goes first because it keeps visual lines apart (a name and the
    contact line often share a baseline). pypdf is the fallback.
    """
    text = ""
    engine = ""
    try:
        import pdfplumber  # layout-aware, keeps the name on its own line

        with pdfplumber.open(io.BytesIO(data)) as pdf:
            text = "\n".join((pg.extract_text() or "") for pg in pdf.pages)
        engine = "pdfplumber"
    except Exception:  # noqa: BLE001 - fall through to pypdf
        text = ""

    if len(text.strip()) < 60:
        try:
            from pypdf import PdfReader

            reader = PdfReader(io.BytesIO(data))
            text = "\n".join((p.extract_text() or "") for p in reader.pages)
            engine = "pypdf"
        except Exception:  # noqa: BLE001 - keep whatever we have
            pass

    return text, engine or "none"


def _clean_lines(text: str) -> list[str]:
    out = []
    # Some PDF fonts export their bullet glyph as a literal "(cid:127)" token.
    text = re.sub(r"\(cid:\d+\)", "•", text)
    for raw in text.splitlines():
        line = (raw.replace("\u2022", "•").replace("\uf0b7", "•").replace("\x7f", "")
                   .replace("\t", " "))
        line = re.sub(r"[ ]{2,}", "  ", line).strip()
        if line:
            out.append(line)
    return out


def _match_heading(line: str):
    """Return the canonical section a heading line introduces, else None."""
    probe = re.sub(r"[^a-z& ]", "", line.lower()).strip()
    if not probe or len(probe) > 40:
        return None
    # Headings are short, often uppercase or title case, no sentence punctuation.
    if len(line.split()) > 5:
        return None
    for canon, aliases in SECTION_ALIASES.items():
        for alias in aliases:
            if probe == alias or probe.startswith(alias + " ") or probe.endswith(" " + alias):
                return canon
    return None


def split_sections(lines: list[str]) -> dict[str, list[str]]:
    sections: dict[str, list[str]] = {"header": []}
    current = "header"
    for line in lines:
        head = _match_heading(line)
        if head:
            current = head
            sections.setdefault(current, [])
            continue
        sections.setdefault(current, []).append(line)
    return sections


def find_skills(text: str) -> list[str]:
    """Canonical skills present in the text, ordered by first appearance."""
    low = text.lower()
    found: list[tuple[int, str]] = []
    for alias, canon in ALIAS_TO_SKILL.items():
        pattern = r"(?<![a-z0-9+#.])" + re.escape(alias) + r"(?![a-z0-9+#])"
        m = re.search(pattern, low)
        if m:
            found.append((m.start(), canon))
    found.sort()
    seen, ordered = set(), []
    for _, canon in found:
        if canon not in seen:
            seen.add(canon)
            ordered.append(canon)
    return ordered


def _guess_name(lines: list[str]) -> str:
    for line in lines[:6]:
        probe = line.strip()
        if not probe:
            continue
        # A parser sometimes glues the name to the contact line: cut the
        # contact details off first, then judge what is left.
        probe = EMAIL_RE.sub("", probe)
        probe = PHONE_RE.sub("", probe)
        probe = LINKEDIN_RE.sub("", probe)
        probe = re.split(r"[|•·]", probe)[0]
        probe = re.split(r",", probe)[0]
        probe = re.sub(r"\s{2,}", " ", probe).strip(" -")
        if not probe or re.search(r"\d", probe):
            continue
        words = probe.split()
        if 1 < len(words) <= 4 and len(probe) <= 40:
            if probe.isupper():
                return probe.title()
            if probe.istitle() or all(w[:1].isupper() for w in words):
                return probe
    return ""


def _guess_branch(text: str) -> str | None:
    low = text.lower()
    for branch, keys in BRANCH_KEYWORDS.items():
        if any(k in low for k in keys):
            return branch
    return None


def _guess_level(text: str) -> str | None:
    low = text.lower()
    best = None
    for pattern, level in DEGREE_PATTERNS:
        if re.search(pattern, low):
            if best is None or LEVEL_RANK[level] > LEVEL_RANK[best]:
                best = level
    return best


def _guess_college(lines: list[str]) -> str:
    for line in lines:
        low = line.lower()
        if any(k in low for k in ("college", "institute", "university", "polytechnic")):
            for chunk in re.split(r"\s[-–|]\s|,", line):
                if any(k in chunk.lower() for k in ("college", "institute", "university", "polytechnic")):
                    return chunk.strip(" ,|-.")
    return ""


CONTINUATION_ENDINGS = ("through", "and", "of", "to", "with", "for", "in", "the", "a", "on",
                        "by", "at", "from", "or")


def _bullets(lines: list[str], limit: int = 8) -> list[str]:
    """Bullet lines, with PDF line-wraps joined back into one sentence."""
    out: list[str] = []
    for line in lines:
        probe = line.lstrip("•-*·– \x7f\uf0b7").strip()
        if len(probe) <= 3:
            continue
        if out:
            prev = out[-1]
            wrapped = (not prev.endswith((".", "!", "?"))
                       and (probe[:1].islower() or probe[:1].isdigit()
                            or prev.rstrip().endswith(CONTINUATION_ENDINGS)))
            if wrapped:
                out[-1] = prev.rstrip() + " " + probe
                continue
        out.append(probe)
    return out[:limit]


def _guess_years(text: str) -> float:
    """Rough years-of-experience estimate: explicit statements win, else internships."""
    m = re.search(r"(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)\s+(?:of\s+)?experience", text, re.I)
    if m:
        return float(m.group(1))
    months = re.findall(r"(\d+)\s*(?:months?|month\b)", text, re.I)
    if months:
        return round(sum(int(x) for x in months) / 12, 1)
    if re.search(r"intern", text, re.I):
        return 0.3
    return 0.0


def parse_resume(data: bytes, filename: str = "resume.pdf") -> dict:
    """Parse a resume PDF into the profile structure the rest of the app uses."""
    text, engine = extract_text(data)
    warnings: list[str] = []

    if len(text.strip()) < 80:
        warnings.append(
            "No readable text layer found - this PDF looks like a scan or an image. "
            "Upload a text-based PDF, or fill the fields in the Manual edit tab."
        )
        return {
            "name": "",
            "email": "",
            "phone": "",
            "links": {},
            "summary": "",
            "education": [],
            "skills": [],
            "projects": [],
            "achievements": [],
            "experience": [],
            "level": None,
            "branch": None,
            "cgpa": None,
            "college": "",
            "years_experience": 0.0,
            "raw_text": "",
            "engine": engine,
            "filename": filename,
            "warnings": warnings,
        }

    lines = _clean_lines(text)
    sections = split_sections(lines)
    header_text = "\n".join(sections.get("header", [])[:12])

    email = (EMAIL_RE.search(text) or [None])[0] if EMAIL_RE.search(text) else ""
    phone = find_phone(header_text + "\n" + text)
    links = {}
    li = LINKEDIN_RE.search(text)
    gh = GITHUB_RE.search(text)
    if li:
        links["linkedin"] = li.group(0) if li.group(0).startswith("http") else "https://" + li.group(0)
    if gh:
        links["github"] = gh.group(0) if gh.group(0).startswith("http") else "https://" + gh.group(0)

    cgpa_m = CGPA_RE.search(text)
    cgpa = None
    if cgpa_m:
        try:
            val = float(cgpa_m.group(1))
            cgpa = val if val <= 10 else round(val / 10, 2)
        except ValueError:
            cgpa = None

    education_lines = sections.get("education", [])
    if not education_lines:
        education_lines = [l for l in lines if re.search(r"b\.?tech|b\.?e\.|cgpa|college|12th|10th", l, re.I)][:6]

    profile = {
        "name": _guess_name(lines),
        "email": email,
        "phone": phone,
        "links": links,
        "summary": " ".join(sections.get("summary", []))[:600],
        "education": _bullets(education_lines, 6),
        "skills": find_skills(text),
        "projects": _bullets(sections.get("projects", []), 10),
        "achievements": _bullets(sections.get("achievements", []), 10),
        "experience": _bullets(sections.get("experience", []), 8),
        "level": _guess_level(text),
        "branch": _guess_branch(text),
        "cgpa": cgpa,
        "college": _guess_college(education_lines or lines),
        "years_experience": _guess_years(text),
        "raw_text": text,
        "engine": engine,
        "filename": filename,
        "warnings": warnings,
    }

    if not profile["skills"]:
        warnings.append("No known skills matched - add skills to the resume or use Manual edit.")
    if not profile["name"]:
        warnings.append("Name not detected - set it in Manual edit.")
    if not profile["level"]:
        warnings.append("Education level not detected - set it in Manual edit.")
    profile["parsed_on"] = date.today().isoformat()
    return profile


def profile_completeness(profile: dict) -> int:
    """0-100 quick quality score so the UI can nudge the user."""
    checks = [
        bool(profile.get("name")),
        bool(profile.get("email")),
        bool(profile.get("phone")),
        bool(profile.get("skills")),
        bool(profile.get("education")),
        bool(profile.get("projects")),
        bool(profile.get("achievements")),
        bool(profile.get("level")),
        bool(profile.get("links")),
    ]
    return round(100 * sum(checks) / len(checks))
