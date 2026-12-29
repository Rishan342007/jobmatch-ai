# JobMatch AI Agent

**Built by Rishan N — Roll No 2117240040122**

An AI job-matching agent built as a college project. Upload a resume PDF and the app parses it, scores 42 demo job postings against it, explains every score, finds the skill gaps, prepares a tailored resume, cover letter and application email, drills you for the interview, and tracks every application with a deadline countdown.

It runs completely offline. No API key, no paid service, no internet connection needed.

```bash
pip install -r requirements.txt
streamlit run app.py
```

---

## Contents

- [What it does](#what-it-does)
- [The 27 features](#the-27-features)
- [Quick start](#quick-start)
- [Demo mode](#demo-mode)
- [How it works (architecture)](#how-it-works-architecture)
- [How this is an agent, not a chatbot](#how-this-is-an-agent-not-a-chatbot)
- [Screenshots](#screenshots)
- [Project structure](#project-structure)
- [Optional: LLM planner](#optional-llm-planner)
- [About the job data](#about-the-job-data)
- [Validation](#validation)
- [Limitations and v2](#limitations-and-v2)

---

## What it does

1. **Reads a resume.** A text-based PDF is parsed into name, contact, education, skills, projects, achievements and experience. A scanned PDF is detected and reported instead of being silently half-read.
2. **Matches it against jobs.** Each posting gets a 0-100% score built from five named components (skills, education, location, salary, experience). Nothing is a black box: every point is traceable.
3. **Tells you what is missing.** Per job: the exact skills to add, a free way to learn each one, and a four-week plan with a deliverable per week.
4. **Prepares the application.** ATS check, tailored summary, tailored resume PDF, cover letter, application email, interview questions with answer tips.
5. **Tracks it.** SQLite-backed application tracker with status, applied date, deadline, days left and charts.
6. **Answers questions.** A chat agent with real tools and memory: "which company suits me best?", "what do I need for Valeo?", "what closes in the next 10 days?", "write a cover letter for Zoho".

The UI switches between **English, Tamil, Malayalam, Telugu and Hindi**, and between **dark and light** themes.

---

## The 27 features

| # | Feature | Where |
|---|---|---|
| 1 | Resume PDF upload + auto parse | Sidebar |
| 2 | Structured profile (skills, education, projects, achievements) | Sidebar / Matches |
| 3 | ATS score out of 100 | Job detail → ATS |
| 4 | Missing-keyword highlight | Job detail → ATS |
| 5 | Resume strength tips | Job detail → ATS |
| 6 | Save / load profile | Sidebar / Profile page, saved per account under `.jobmatch/users/<id>/profile.json` |
| 7 | Sample resume demo mode | Sidebar button, or `?demo=1` |
| 8 | Match score % | Matches cards |
| 9 | Why-this-match breakdown | Job detail → Overview |
| 10 | Filters: location, salary, internship/full-time | Matches |
| 11 | Search + sort by match / deadline / pay | Matches |
| 12 | Job detail card with official apply link | Job detail |
| 13 | Compare two jobs side by side | Compare page |
| 14 | Bookmark jobs | Matches, Job detail |
| 15 | Skill gap list per job | Job detail → Interview tab |
| 16 | Week-wise learning roadmap | Job detail → Interview tab |
| 17 | Interview questions + answer tips | Job detail → Interview tab |
| 18 | Cover letter generator | Job detail → Tailor |
| 19 | Application email draft | Job detail → Tailor |
| 20 | Application tracker (applied / pending / rejected) | Tracker |
| 21 | Deadline countdown | Cards, tracker, job detail |
| 22 | Dashboard charts | Tracker |
| 23 | Export full report PDF | Report page |
| 24 | Chat assistant that knows the resume and jobs | Chat |
| 25 | Chat memory (notes + last job discussed) | Chat, `.jobmatch/users/<id>/memory.json` |
| 26 | Five-language UI (EN / TA / ML / TE / HI) | Sidebar |
| 27 | Dark / light theme with card UI | Sidebar |

### Added after the first build

| Feature | Where |
|---|---|
| Signup / login with salted PBKDF2 hashes (stdlib only) | Login screen |
| Per-user data isolation (profile, bookmarks, tracker, memory, activity) | `.jobmatch/users/<id>/` |
| Guest mode so a first-time visitor is never blocked | Login screen |
| Profile page: college, branch, year, CGPA, skills, preferences, language, theme | Profile |
| Notification bell with a count for deadlines inside 7 days | Header |
| Recent activity: last viewed jobs and last searches | Profile |
| Count-up stat numbers, page fade/slide, hover lift | Everywhere |
| Cached parsing and match scoring (`st.cache_data`) | Page switches |
| Deployment guide | `docs/DEPLOY.md` |

---

## Accounts and privacy

- Passwords are stored as `hashlib.pbkdf2_hmac("sha256", password, salt, 200000)`
  with a random 16-byte salt per user. The plain password is never written anywhere.
- The login is remembered with a random token in the URL (`?s=...`) checked against a
  `sessions` table, so a page refresh does not log you out.
- Each account has its own folder: `.jobmatch/users/<id>/` holding `profile.json`,
  `memory.json`, `tracker.db` and `activity.json`. Two accounts on one machine cannot
  see each other's rows.
- **Continue as guest** is the same code path with the user id `guest`, so the app
  always has a way in without an account.
- `.jobmatch/` is local to the machine and is not part of the repository.

---

## Quick start

Requirements: Python 3.10 or newer.

```bash
pip install -r requirements.txt
streamlit run app.py
```

The app opens at http://localhost:8501.

On Windows, if `streamlit` is not on PATH:

```bash
python -m streamlit run app.py
```

To rebuild the demo resume PDF:

```bash
python scripts/make_sample_resume.py
```

To regenerate the screenshots (needs Google Chrome and `playwright`):

```bash
python scripts/screenshots.py
```

---

## Demo mode

Two ways to see the app working immediately:

- Click **Load demo resume** in the sidebar, or
- Open `http://localhost:8501/?demo=1`

The demo resume is `samples/sample_resume.pdf`, a one-page ECE resume that the parser reads like any other upload. Demo mode also makes the screenshots reproducible.

URL parameters, used by the screenshot script:

| Parameter | Effect |
|---|---|
| `demo=1` | load the sample resume |
| `page=matches\|job\|compare\|chat\|tracker\|report\|about` | open a page |
| `lang=en\|ta\|ml\|te\|hi` | set the language |
| `theme=dark\|light` | set the theme |
| `ask=...` | send a question to the chat agent on load |

---

## How it works (architecture)

```
app.py  (Streamlit UI - 7 pages, custom CSS)
  |
  +-- jobmatch/resume_parser.py   PDF -> text (pdfplumber, pypdf fallback) -> profile
  +-- jobmatch/skills.py          ~90 skills: aliases, category, free learning path
  +-- jobmatch/jobs.py            42-posting dataset, geo distance, filters
  +-- jobmatch/matcher.py         match score, ATS score, 4-week gap plan
  +-- jobmatch/interview.py       question generator + STAR skeleton
  +-- jobmatch/tailoring.py       summary, cover letter, email, resume PDF, report PDF
  +-- jobmatch/agent.py           tool registry + local planner + memory
  +-- jobmatch/llm.py             optional OpenAI-compatible planner
  +-- jobmatch/tracker.py         SQLite applications + bookmarks
  +-- jobmatch/i18n.py            5 languages + language detection
  +-- jobmatch/ui.py              theme CSS, cards, badges
  +-- jobmatch/data/jobs.json     demo dataset
```

### The match score

| Component | Weight | What it measures |
|---|---|---|
| Skills | 45% | Weighted coverage of required + nice-to-have skills (soft skills count half) |
| Education | 15% | Degree level and branch against the posting, including over-qualification |
| Location | 15% | Preferred cities, else straight-line distance from your home base |
| Salary | 10% | Pay against your minimum |
| Experience | 15% | Required years against the years detected on the resume |

The score is capped and slightly discounted when a posting lists very few requirements, because a two-skill posting is weak evidence of fit.

### The ATS score

60% keyword coverage (the posting's required and nice-to-have skills found on the resume) plus 40% format checks: email, phone, link, skills section, education, projects, achievements, measurable numbers, length, and a readable text layer. Every failed check is listed with a fix.

---

## How this is an agent, not a chatbot

| Agent ingredient | Where it lives |
|---|---|
| **Tools** | `jobmatch/agent.py` exposes `search_jobs`, `top_matches`, `job_detail`, `skill_gap`, `ats_check`, `deadlines`, `cover_letter`, `email_draft`, `interview_questions`, `compare_jobs`, `remember`, `bookmark`, `resume_tips`. The chat calls these; the UI calls the same functions. |
| **Memory** | The parsed resume, preferences, the last job discussed and anything you say "remember" persist in `.jobmatch/users/<id>/`, so each account has its own. |
| **Loop** | The planner picks a tool from the question, reads the result, then answers from it. With an API key this is an LLM function-calling loop; without one, a deterministic planner drives the same tools. |
| **Grounding** | Every number in an answer comes from the dataset or the resume. The model never invents a job, a score or a deadline. |
| **Trace** | The Chat page shows the exact tool calls behind each answer under *Agent trace*. |

---

## Screenshots

| File | What it shows |
|---|---|
| `screenshots/01_login.png` | Sign-in screen with guest mode |
| `screenshots/02_matches.png` | Matches: dense job table with match score and days left, filters above |
| `screenshots/03_job_detail.png` | Job detail with the why-this-match breakdown |
| `screenshots/04_compare.png` | Two jobs compared side by side |
| `screenshots/05_chat_agent.png` | Chat agent answering with its tool trace |
| `screenshots/06_tracker.png` | Application tracker with charts |
| `screenshots/07_profile.png` | Profile page with account, details and preferences |
| `screenshots/08_notifications.png` | Notification bell open with upcoming deadlines |
| `screenshots/09_tamil_light.png` | Tamil labels in the light theme |
| `screenshots/10_tamil_dark.png` | Tamil labels in the dark theme |

All screenshots are 1500x1050, captured from the running app at
`device_scale_factor=1` by `scripts/screenshots.py`.

The demo resume in `samples/` uses placeholder contact details (`asha.menon@example.com`, `+91 90000 00000`) so the repository can be published safely.

---

## Project structure

```
jobmatch-ai/
├── app.py                    Streamlit app (8 pages, sign-in gate first)
├── requirements.txt
├── README.md
├── .streamlit/config.toml    dark base theme
├── jobmatch/                 the package (parser, matcher, agent, ...)
├── samples/sample_resume.pdf demo resume
├── screenshots/              real screenshots of the running app
├── docs/                     project report (PDF), VIVA_GUIDE.md, DEPLOY.md
└── scripts/                  sample resume, screenshots, report builders
```

---

## Optional: LLM planner

The app works without any key. To use an LLM for planning and phrasing:

```bash
export JOBMATCH_LLM_KEY=sk-...          # or OPENAI_API_KEY
export JOBMATCH_LLM_MODEL=gpt-4o-mini   # optional
export JOBMATCH_LLM_BASE=https://api.openai.com/v1   # optional, any compatible endpoint
```

If the call fails for any reason the agent falls back to the local planner, so a demo never breaks.

---

## About the job data

`jobmatch/data/jobs.json` holds **42 demo postings** across 28 companies. The roles, pay, dates and deadlines are illustrative samples written for this project. **They are not live vacancies.**

Every `apply_url` points at a **real company careers page**, verified on 21 December 2026, so the Apply button always lands on an official site. Confirm the actual vacancy and last date there before applying.

There is no LinkedIn scraping and no automatic application submission anywhere in this project: both break the platform's terms and risk the account. The "prepare application" flow drafts the email and opens the official page for the user to complete.

---

## Validation

Run on the bundled demo resume (21 Dec 2026):

- Parser: pdfplumber engine, 27 skills detected, CGPA read from the resume, branch ECE, 0 warnings, 100% profile completeness.
- 42 postings scored; top match 93.7%, median 72.3%, lowest 56.5%.
- ATS score for the top match: 92.5/100, no missing keywords.
- All PDF exports (tailored resume, match report, project report) build without error.
- Screenshots in `screenshots/` were captured from the running app, not mocked up.

---

## Limitations and v2

- **Job data is a demo set.** A production version needs a live feed. The honest options are official company career APIs, government portals, or a licensed job API. Scraping LinkedIn is not one of them.
- **Voice input is planned for v2.** Browser speech recognition (Web Speech API) is uneven across browsers, and a half-working microphone button is worse than none. It was left out deliberately; the chat is typed for now.
- **Resume parsing is heuristic.** Multi-column PDFs, tables and scans can confuse any parser. The app flags what it could not read and offers manual editing.
- **Scanned PDFs need OCR.** No OCR dependency is bundled, to keep `pip install` light.
- **The match score is a model, not a verdict.** It ranks the list; it does not predict an offer.
- **Light theme, sidebar dropdowns.** Streamlit's base theme is dark, so in light mode the sidebar dropdowns keep a dark widget skin in some browsers. Cosmetic, does not affect any function; fix planned.
- **Indic labels need a system font.** Tamil, Malayalam, Telugu and Hindi render with the OS fonts. Windows, macOS and Android ship them; a bare Linux container may show boxes until `fonts-noto` is installed.

Possible v2 additions: OCR fallback, live job APIs, voice input, a proper Streamlit custom component for the chat, and multi-resume comparison.

---

*Built by Rishan N — Roll No 2117240040122 · JobMatch AI Agent v1.0*
