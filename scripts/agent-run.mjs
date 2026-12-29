#!/usr/bin/env node
/**
 * The scheduled run.
 *
 * This is the part of the agent that works while nobody has the page open. A GitHub Action runs it
 * once a day. It reads the same public SmartRecruiters boards the app reads (no key, no account) and
 * records what it saw in agent_runs.json: how many rows each board listed, which ids are new since
 * the previous run, which are gone, and whether a board failed.
 *
 * It deliberately does not touch the postings file. The app already reads these boards live when it
 * opens, so writing them here as well would list the same job twice. The run's job is to be the
 * agent's memory of the market between visits, not a second copy of the feed.
 *
 * What it will not do:
 *  - It never writes checked_at. checked_at means a person opened the posting; a machine reading a
 *    board is fetched_at and nothing else.
 *  - It never invents a posting, and never reports a number it did not read from a board.
 *  - If a board fails, the run record says which one and why.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const POSTINGS = join(root, "src/data/postings.json");
const RUNS = join(root, "src/data/agent_runs.json");
// The site serves the published copy of this file, so the run has to write that one too. Without it
// the published record would only change when someone cut a new build, and the app would start
// saying "no recent run" two days later while the schedule was working perfectly.
const PUBLISHED = join(root, "prebuilt/preview/agent_runs.json");

const BOARDS = [
  { id: "Freshworks", label: "Freshworks" },
  { id: "Continental", label: "Continental" },
];
const API = (id) => `https://api.smartrecruiters.com/v1/companies/${id}/postings?limit=100`;
const INDIA = /(india|chennai|bengaluru|bangalore|hyderabad|pune|mumbai|gurgaon|gurugram|noida|coimbatore|remote)/i;

const nowIso = () => new Date().toISOString();
const readJson = (p, fallback) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : fallback);

async function board(board) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(API(board.id), { signal: ctrl.signal, headers: { accept: "application/json" } });
    if (!res.ok) return { board, ok: false, error: `HTTP ${res.status}`, jobs: [] };
    const data = await res.json();
    const jobs = (data.content || []).map((p) => ({
      id: `live-${board.id.toLowerCase()}-${p.id}`,
      title: p.name,
      company: board.label,
      city: p.location?.city || "",
      location: [p.location?.city, p.location?.country].filter(Boolean).join(", "),
      type: p.typeOfEmployment?.label || "Not stated",
      apply_url: p.ref || `https://jobs.smartrecruiters.com/${board.id}/${p.id}`,
      posted: p.releasedDate ? String(p.releasedDate).slice(0, 10) : null,
      live: true,
      board: board.id,
      fetched_at: nowIso(),
      skills_source: "none",
    })).filter((j) => INDIA.test(`${j.city} ${j.location}`));
    return { board, ok: true, jobs };
  } catch (e) {
    return { board, ok: false, error: String(e?.message || e), jobs: [] };
  } finally {
    clearTimeout(t);
  }
}

const main = async () => {
  const started = nowIso();
  const data = readJson(POSTINGS, { postings: [] });
  const runsBefore = readJson(RUNS, { runs: [] });
  const previous = (runsBefore.runs || [])[0];
  const beforeIds = new Set(previous?.ids || []);

  const results = await Promise.all(BOARDS.map(board));
  const fresh = results.flatMap((r) => r.jobs);
  const freshIds = new Set(fresh.map((j) => j.id));
  const added = fresh.filter((j) => !beforeIds.has(j.id));
  const gone = [...beforeIds].filter((id) => !freshIds.has(id));

  const run = {
    id: `run-${started}`,
    started_at: started,
    finished_at: nowIso(),
    cadence: "daily",
    boards: results.map((r) => ({ id: r.board.id, label: r.board.label, ok: r.ok, error: r.error || null, count: r.jobs.length })),
    live_rows: fresh.length,
    ids: fresh.map((j) => j.id),
    new_postings: previous ? added.length : null,
    closed_postings: previous ? gone.length : null,
    new_titles: added.slice(0, 10).map((j) => ({ title: j.title, company: j.company, city: j.city })),
    checked_snapshot: data.generated_at || null,
    note: results.some((r) => !r.ok)
      ? `Some boards could not be read (${results.filter((r) => !r.ok).map((r) => `${r.board.id}: ${r.error}`).join("; ")}). Their previous rows were left in place.`
      : `Read ${results.length} boards. ${fresh.length} live rows${previous ? `, ${added.length} new since the last run, ${gone.length} no longer listed` : " (first recorded run, so nothing to compare yet)"}.`,
  };
  const runs = readJson(RUNS, { runs: [] });
  const list = [run, ...(runs.runs || [])].slice(0, 30);
  const body = JSON.stringify({ runs: list }, null, 1);
  writeFileSync(RUNS, body);
  // The same bytes, in the folder Pages actually serves.
  mkdirSync(join(root, "prebuilt/preview"), { recursive: true });
  writeFileSync(PUBLISHED, body);

  console.log(JSON.stringify(run, null, 1));
};

main().catch((e) => { console.error(e); process.exit(1); });
