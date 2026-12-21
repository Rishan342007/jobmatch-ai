# JobMatch AI Agent — static build

Everything runs in the browser. No server, no Python, no network at runtime.

## Serve it

`dist/index.html` is the whole app: one file with the JS and CSS inlined.
Vite's `base` is `/jobmatch-ai/`, so it expects to be served from a path like
`https://<user>.github.io/jobmatch-ai/`.

For GitHub Pages as a project site, publish the contents of `dist/` at the repository root
(or set Pages to the `dist` folder). If the repository is named something other than
`jobmatch-ai`, change `base` in `vite.config.ts` to match and rebuild.

Local check:

    mkdir -p /tmp/pages/jobmatch-ai && cp dist/index.html /tmp/pages/jobmatch-ai/
    cd /tmp/pages && python3 -m http.server 8000
    # open http://localhost:8000/jobmatch-ai/

## Rebuild

    npm install
    npm run build      # writes dist/index.html

## What is inside

- `src/lib/score.ts` — matching and scoring, ported from the Python matcher. Verified against
  the Python output for all 42 postings: identical scores.
- `src/lib/ats.ts` — ATS score and the tailored-resume summary/coverage. Also verified identical
  to the Python version on all 42 postings.
- `src/data/` — the 42 postings, the demo resume profile, place coordinates, and the five
  language strings.
- Routing is hash based (`#/matches`, `#/job`, `#/compare`, …) so a refresh or a deep link
  never 404s.

Demo data loads on first paint: no upload and no account needed.
