# Viva and demo guide — JobMatch AI Agent

For Rishan N (Roll No 2117240040122). Short, honest answers about **this** codebase. Read it once, then practise saying them out loud in your own words.

---

## The 60-second summary (say this first)

"JobMatch AI Agent is an AI agent that reads a resume PDF, scores 42 job postings against it, explains every score, tells me what skills to learn, prepares a tailored resume, cover letter and email, drills me for the interview, and tracks every application with its deadline. It runs fully offline with no paid API. It is built in Python with Streamlit, and the matching, ATS scoring and gap planning are all deterministic code I wrote, not a black box."

---

## Basics

**1. What exactly did you build?**
A Streamlit web app (`app.py`) plus a Python package (`jobmatch/`). Seven pages: Matches, Job detail, Compare, Chat, Tracker, Report, About. The package does resume parsing, matching, ATS scoring, interview questions, PDF generation, the chat agent, the SQLite tracker and the five-language strings.

**2. What is an "agent" here, and how is it different from a chatbot?**
A chatbot takes text and returns text. This app has four things a chatbot does not:
- **Tools**: `jobmatch/agent.py` exposes 13 real functions — `search_jobs`, `top_matches`, `job_detail`, `skill_gap`, `ats_check`, `deadlines`, `cover_letter`, `email_draft`, `interview_questions`, `compare_jobs`, `remember`, `bookmark`, `resume_tips`. The UI calls them, and the chat calls the same ones.
- **Memory**: the parsed resume, your preferences, the last job discussed and any "remember this" note are saved in `.jobmatch/`.
- **A loop**: the planner reads the question, picks a tool, reads the tool's result, then answers from that result.
- **Grounding**: every number in an answer comes from the dataset or the resume, so it cannot invent a company or a deadline.

You can prove it live: ask "which company suits me best", then open **Agent trace** under the answer and point at the `top_matches` call with its arguments and result.

**3. Walk me through what happens when I upload my resume.**
`resume_parser.py` extracts text with pdfplumber (pypdf as fallback), splits it into sections by heading (education, skills, projects, achievements, experience), pulls the email, phone, links, CGPA, degree level and branch with regex, and matches the text against a taxonomy of about 90 skills in `skills.py`, including aliases. If the PDF has no text layer (a scan), it says so instead of pretending it read it.

**4. How is the match score calculated?**
Five components with fixed weights, in `matcher.py`:
- Skills 45% — weighted coverage of the posting's required and nice-to-have skills. Soft skills like Communication and Documentation count half, because everyone lists them.
- Education 15% — degree level and branch, with a penalty for being under-qualified and for being over-qualified for a diploma-level post.
- Location 15% — preferred cities first, otherwise straight-line distance from your home base (haversine on a small coordinate table).
- Salary 10% — pay against your minimum; neutral 82 if you have not set one.
- Experience 15% — required years against the years detected on the resume.

The weighted sum is also discounted slightly when a posting lists fewer than three requirements, because a two-skill posting is weak evidence of fit.

**5. Why those weights?**
Skills decide whether you can do the job, so they carry the most. Education and location are knock-outs for a fresher, so they matter but cannot rescue a skills mismatch. Salary and experience are smaller because a student usually has no leverage on either. The numbers are in one dictionary at the top of `matcher.py`, so they are easy to change and defend.

**6. What does the ATS score measure?**
An ATS is the software a company uses to filter resumes before a human reads them. My score is 60% keyword coverage (the posting's skills found on the resume) plus 40% format checks: email, phone, link, skills section, education, projects, achievements, measurable numbers, length between 250 and 900 words, and a readable text layer. Each failed check is listed with the fix.

**7. Where does the job data come from? Is it real?**
`jobmatch/data/jobs.json` has 42 postings across 28 companies. The roles, pay and dates are **demo data** I wrote for the project — I say that in the README, in the UI and in the report. The `apply_url` for every posting is a **real company careers page** that I verified, so the Apply button always lands on an official site. The user still has to check the live vacancy there.

**8. Does it apply to jobs automatically?**
No, deliberately. There is no auto-submit and no LinkedIn scraping anywhere in the code. Scraping LinkedIn breaks their terms and risks the account, and auto-submitting an application the student has not read is a bad idea. The app drafts the email, opens the official page, and the student completes it.

**9. Where is the data stored?**
- Application tracker and bookmarks: SQLite at `.jobmatch/tracker.db` (`tracker.py`, standard library `sqlite3`).
- Saved profile: `.jobmatch/profile.json`.
- Agent memory: `.jobmatch/memory.json`.
- Job dataset: `jobmatch/data/jobs.json`, read-only.
Nothing goes to a server. Delete the `.jobmatch/` folder and it is a clean install again.

**10. What happens with no internet or no API key?**
Everything works. The LLM is optional: if `JOBMATCH_LLM_KEY` is set, `llm.py` runs an LLM tool-calling loop; if it is missing or the call fails, `agent.py` falls back to a deterministic planner that calls the same 13 tools. So the demo cannot break in front of an examiner.

**11. How do the five languages work?**
`i18n.py` holds every interface label in English, Tamil, Malayalam, Telugu and Hindi. `t(key, lang)` returns the right one. For the chat, `detect_lang()` looks at the Unicode script of the message, and for romanised input it checks a small keyword list (for example "enna", "venum", "mujhe", "kavali"), so a Tanglish question gets a Tamil-framed answer. Job data and generated documents stay in English, because that is what employers read.

**12. Why is there no voice input?**
Because browser speech recognition (Web Speech API) behaves differently in every browser and needs a network service in Chrome. A microphone button that works on my laptop and fails in the lab is worse than no button. It is listed as v2 in the README and on the About page. What it would take: a proper Streamlit custom component with a Web Speech front end, a text fallback, and a permission prompt.

**13. What are the honest limitations?**
- The job list is demo data; a real product needs a live feed.
- Resume parsing is heuristic — multi-column layouts and scans can confuse it, and OCR is not bundled.
- The match score ranks postings; it does not predict an offer.
- In light theme the sidebar dropdowns keep Streamlit's dark widget skin in some browsers (cosmetic).
- The Indic labels need a system font with Indic coverage; Windows, macOS and Android have one, a bare Linux container may not.

**14. What would v2 need?**
Voice input as a real component. A live job source through an official API or a licensed job API, with a cache and a refresh schedule. OCR for scanned resumes. Multi-resume comparison. And a proper test suite — right now there are smoke checks, not unit tests.

**15. What was the hardest part?**
Making the score explainable instead of a single number. The first version gave almost every posting 95%+ because the skills were thin and soft skills counted fully. I added soft-skill weighting, over-qualification penalties and a discount for thin postings, then checked the spread: top 93.7%, median 72.3%, lowest 56.5%. A score that does not separate the jobs is useless.

---

## Three questions an examiner is likely to ask

**16. "Isn't this just a wrapper around ChatGPT?"**
No. There is no model in the default path. Parsing, matching, ATS scoring, the gap plan, the interview questions and the PDFs are code in `jobmatch/`. The LLM is an optional extra that only chooses which of my tools to call and how to phrase the answer — it never computes a score. You can turn the key off and every number stays the same.

**17. "Show me it failing gracefully."**
Two demos: (a) upload a scanned PDF — the app says it found no text layer and offers manual editing instead of inventing a profile; (b) unset the API key and ask a question — the badge changes to "Planner: local rules" and the answer is identical in content. Also: every posting with a deadline in the past is filtered out rather than shown as open.

**18. "How would this scale to 10,000 jobs?"**
Three changes: move the postings from JSON into a database with an index on city, type and deadline; precompute the skill sets per posting once instead of per request; and for semantic matching, embed the resume and the postings and use a vector index for the first pass, with the weighted scorer as the re-ranker. The scorer itself is O(skills) per posting, so the current approach is fine up to a few thousand rows.

---

## Demo order (about 4 minutes)

1. Open with `?demo=1` — say "this is the demo resume loaded, everything you see is computed from it".
2. **Matches**: point at the score, the "You already have" and "Add these" pills, and change a filter (location → Chengalpattu) so the list reorders.
3. **Job detail → Why this match**: read the five bars and one note, for example "same city as your home base".
4. **ATS tab**: show the score, the missing keywords and one failed check.
5. **Tailor tab**: download the tailored resume PDF, open it, show the tailored summary at the top.
6. **Interview tab**: show the 4-week roadmap and one question with its tip.
7. **Chat**: ask "what skills do I need for Valeo?" then open **Agent trace** and say "that is the tool it called".
8. **Tracker**: show the charts and the days-left countdown.
9. Close on the **About** page: the architecture block and the 27 features.

If time is short: steps 2, 3, 5, 7 and 9 are the ones that carry the argument.

---

Built by Rishan N — Roll No 2117240040122
