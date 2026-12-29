# JobMatch AI Agent — static build

Pure client-side React + TypeScript + Vite single-page app. No server, no API keys.

## Run locally
```
npm ci
npm run build          # writes dist/index.html (one self-contained file)
python3 -m http.server 8080 --directory dist
```
Open http://localhost:8080/ (the built file also works when served from a subfolder).

## Deploy to GitHub Pages
`vite.config.ts` sets `base: "/jobmatch-ai/"`, so push `dist/index.html` to the `jobmatch-ai`
Pages site and open https://rishan342007.github.io/jobmatch-ai/. Routing is hash-based
(`#/matches`, `#/tracker`, ...) so no 404 fallback is needed.

## What is inside
- `src/lib/score.ts` — job matcher (ported from the Python reference; verified 0 mismatches on all 42 postings)
- `src/lib/ats.ts` — ATS check + tailored summary/coverage (0 mismatches)
- `src/lib/resume.ts` — resume parser via pdf.js (identical output to the Python parser on the demo resume)
- `src/lib/account.ts` — device-local accounts (localStorage only, never uploaded)
- `src/data/jobs.json` — 42 sample postings with real company careers links; demo dataset, clearly marked in the UI

Built by Rishan N — Roll No 2117240040122
