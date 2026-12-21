# JobMatch AI Agent — static build

Runs entirely in the browser. No server, no Python, no network at runtime.

Publish `dist/index.html` (one file, everything inlined) at a path served as
`https://<user>.github.io/jobmatch-ai/`. Vite `base` is already `/jobmatch-ai/`.
If the repository name differs, change `base` in `vite.config.ts` and rebuild.

Local check:

    mkdir -p /tmp/pages/jobmatch-ai && cp dist/index.html /tmp/pages/jobmatch-ai/
    cd /tmp/pages && python3 -m http.server 8000     # open /jobmatch-ai/

Rebuild: `npm install && npm run build`

Inside:
- `src/lib/score.ts` matching/scoring, ported from Python, identical on all 42 postings.
- `src/lib/ats.ts` ATS score + tailored summary, identical to Python on all 42.
- `src/lib/resume.ts` resume parser ported from Python; identical fields, skills and order
  on the demo resume (27 skills, 100% complete).
- `src/lib/pdf.ts` pdf.js text extraction (worker inlined as a blob, no CDN).
- `src/lib/pdfout.ts` jsPDF one-page tailored resume, generated in the browser.
- `src/data/` postings, demo profile, place coordinates, skill aliases, 5 language strings.
- Hash routing (`#/matches`, `#/job`, …) so refresh and deep links never 404.
