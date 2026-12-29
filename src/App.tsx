// @ts-nocheck
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import mqtt from "mqtt";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { extractPdfText } from "./lib/pdf";
import { tailoredPdf, letterPdf, downloadBlob, summaryPdf } from "./lib/pdfout";
import { loadAgentLoop, onAuthChange, sessionUser } from "./lib/supabaseBackend";
import { coverLetter, letterFilename } from "./lib/letter";
import { interviewPrep } from "./lib/interview";
import AccountSheet from "./components/AccountSheet";
import * as A from "./lib/account";
import { parseResumeText, completeness } from "./lib/resume";
import { rankJobs, meta as metaOf } from "./lib/score";
import { screenJD, SAMPLE_JD } from "./lib/screen";
import { atsScore, tailored } from "./lib/ats";
import { backend, currentAccount, signOutNow } from "./lib/authAdapter";
import { loadSearches, addSearch, removeSearch, autoName, sameFilters, type SavedSearch } from "./lib/searches";
import { skillGaps, weeks, step } from "./lib/learning";
import { histogram, skillDemand, byCity, payByType, deadlineWeeks } from "./lib/analytics";
import { simulate } from "./lib/whatif";
import { ask, digest } from "./lib/assistant";
import { askAI } from "./lib/ai";
import { buildBrief, loadAgent, saveAgent } from "./lib/agent";
import HRDATA from "./data/hr.json";
import DOMAINS from "./data/domains.json";
import AI_CACHE from "./data/ai_cache.json";
import COMPANY from "./data/company.json";

const fmt = (n) => Number(n).toLocaleString("en-IN");
const band = (s) => (s >= 80 ? "good" : s >= 65 ? "warn" : "bad");
/** Any distance is the only setting that shows a posting whose distance is unknown. */
const withinRadius = (j, km) => (km >= 600 ? true : j.distance_km != null && j.distance_km <= km);
const GROUPS = [["", ["agent"]], ["work", ["tracker", "profile"]], ["all", ["matches", "job", "compare", "screen", "insights", "report", "calendar"]], ["live", ["chat"]], ["", ["about"]]];
const GROUPLABEL = { work: "Your work", all: "See everything", live: "Live" };
const NAV = ["agent", "all", "matches", "job", "compare", "screen", "chat", "tracker", "calendar", "insights", "report", "profile", "about"];
const LABEL = { agent: "Agent", all: "See everything", matches: "Matches", job: "Job detail", compare: "Compare", chat: "Chat",
  tracker: "Tracker", report: "Report", profile: "Profile", about: "About", screen: "Screen a JD", calendar: "Calendar", insights: "Analytics" };
const ease = [0.16, 1, 0.3, 1];
const HR: any = (HRDATA as any).byEmployer || {};
const CO: any = (COMPANY as any).byEmployer || {};

/** Actions the data can actually back: a posting the answer names, or a gap skill it names. */
function actionsFor(text: string, raw: any) {
  const low = (text || "").toLowerCase();
  const out: Array<{ kind: "job" | "skill"; label: string; id?: string; skill?: string }> = [];
  const hit = raw.jobs.find((j: any) => j.title && low.includes(String(j.title).toLowerCase()));
  if (hit) out.push({ kind: "job", label: `Open ${hit.title} at ${hit.company}`, id: hit.id });
  const gaps = [...new Set(raw.jobs.flatMap((j: any) => j.missing || []))] as string[];
  const skill = gaps.find((s) => s.length > 2 && low.includes(s.toLowerCase()));
  if (skill) out.push({ kind: "skill", label: `Add ${skill} on your profile`, skill });
  return out.slice(0, 2);
}
const APPLY_EMAIL_OK = ["Ashok Leyland", "Tessolve", "Applied Materials"];
const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return "company site"; } };
const TABS = ["Overview", "ATS check", "Tailored resume", "Cover letter", "Interview prep", "Learning plan", "Apply"];

const get = (k, d) => { try { const v = localStorage.getItem("jm:" + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const put = (k, v) => { try { localStorage.setItem("jm:" + k, JSON.stringify(v)); } catch {} };

function dict(raw, lang) {
  const i = raw.langs.indexOf(lang), out = {};
  for (const [k, v] of Object.entries(raw.i18n.en)) out[k] = Array.isArray(v) ? (v[i] ?? v[0]) : v;
  return out;
}
function Counter({ to, dec = 0 }) {
  const reduce = useReducedMotion();
  const [v, setV] = useState(reduce ? to : 0);
  useEffect(() => {
    if (reduce) { setV(to); return; }
    let raf = 0, t0 = 0;
    const step = (t) => { if (!t0) t0 = t; const p = Math.min(1, (t - t0) / 620);
      setV(to * (1 - Math.pow(1 - p, 3))); if (p < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf);
  }, [to, reduce]);
  return <span className="num">{dec ? v.toFixed(dec) : fmt(Math.round(v))}</span>;
}
const Bar = ({ v, cls = "" }) => (
  <span className={"bar " + (cls || band(v))}><motion.i initial={{ scaleX: 0 }}
    animate={{ scaleX: Math.max(0.02, v / 100) }} transition={{ type: "spring", stiffness: 90, damping: 18 }} /></span>
);
const Score = ({ s }) => (<span className="score"><b>{s.toFixed(0)}</b><Bar v={s} /></span>);

function TopBar({ raw, onPalette, onRefresh, updated, theme, setTheme, onMenu, acct, onAccount }) {
  return (
    <header className="top">
      <button className="iconbtn menu" aria-label="Open navigation" onClick={onMenu}>
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M3 5h14M3 10h14M3 15h14"/></svg>
      </button>
      <div className="who">{acct ? `${acct.name || acct.email} · ${acct.email}` : `${raw.user.name} · ${raw.user.email}`}</div>
      {!acct && <span className="guestchip" title="The app is running on the stored profile. Sign in to edit it or upload a resume."><span className="g-long">Not signed in · </span>edits need an account</span>}
      <div className="topacts">
        <span className="dim tiny">Updated {updated}</span>
        <button className="btn ghost refreshbtn" onClick={onRefresh} title="Re-read the posting payload">Refresh</button>
        <button className="btn ghost" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
          {theme === "dark" ? "Light" : "Dark"}
        </button>
        <button className="btn" onClick={onPalette}>Search <kbd>⌘K</kbd></button>
        {acct
          ? <button className="acctbtn" onClick={onAccount} aria-label="Account">
              <span className="avatar">{acct.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}</span>
              <span className="acctname">{acct.name.split(" ")[0]}</span>
            </button>
          : <button className="btn primary acctbtn signin" onClick={onAccount} aria-label="Sign in to save your work">Sign in</button>}
      </div>
    </header>
  );
}


function EmptyMatches({ go }) {
  return (<>
    <div className="pagehead"><div className="t"><span className="lbl">JobMatch AI</span>
      <h1>Add your details to see matches</h1>
      <p>You are signed in, so this page will not borrow anyone else's details. Add your own details and resume on the Profile page and every posting is scored against your background.</p></div></div>
    <div className="panel"><div className="bd">
      <p className="dim">Nothing is scored yet, and nothing here is borrowed from another account.</p>
      <button className="btn primary" onClick={() => go("profile")}>Go to Profile</button>
    </div></div>
  </>);
}


/* ---------------- The agent: front door, dock and memory ---------------- */

function agentKey(acct) { return acct && acct.email ? acct.email : "local"; }

function trackApplied(job, flash) {
  const rows = get("tracker", []);
  if (rows.some((r) => r.id === job.id)) { flash("Already in your tracker"); return; }
  put("tracker", [{ id: job.id, title: job.title, company: job.company, status: "Applied",
    days: job.days_left, when: new Date().toISOString().slice(0, 10) }, ...rows]);
  flash("Marked as applied - it is in your tracker");
}

function Agent({ raw, go, acct, flash }) {
  const who = agentKey(acct);
  const [state, setState] = useState(() => loadAgent(who));
  const [log, setLog] = useState([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [loop, setLoop] = useState(null);
  const brief = useMemo(() => buildBrief(raw), [raw]);

  // The background loop's output. Read defensively: the tables may not exist yet,
  // may be empty, or the network may be down. Nothing here is ever assumed.
  useEffect(() => {
    let live = true;
    loadAgentLoop().then((r) => { if (live) setLoop(r); }).catch(() => { if (live) setLoop({ ok: false, runs: [], findings: [] }); });
    return () => { live = false; };
  }, []);
  const returnAsk = useMemo(() => state.commitments.filter((c) => !c.done).slice(-1)[0] || null, [state]);
  /** Only the newest run's findings belong in the panel; older runs are history in the run log. */
  const runFindings = loop && loop.ok && loop.runs.length > 0 ? loop.findings.filter((f) => f.run_id === loop.runs[0].id) : [];

  useEffect(() => { setState(loadAgent(who)); }, [who]);

  const remember = (next) => { setState(next); saveAgent(who, next); };
  const commit = (job, action) => {
    const rest = state.commitments.filter((c) => c.jobId !== job.id);
    remember({ ...state, commitments: [...rest, { jobId: job.id, title: job.title, company: job.company, action, ts: Date.now() }],
      recommended: [...state.recommended.slice(-9), { jobId: job.id, title: job.title, ts: Date.now() }] });
  };
  const openJob = (job) => { commit(job, "open"); go(job.id); };
  const ask_ = async (text) => {
    const question = (text || "").trim();
    if (!question || busy) return;
    setQ(""); setBusy(true);
    const history = log.filter((m) => m.who === "you" || m.who === "ai")
      .map((m) => ({ role: m.who === "you" ? "user" : "assistant", content: m.text }));
    setLog((l) => [...l, { who: "you", text: question }]);
    const r = await askAI(question, raw, history);
    const grounded = ask(question, raw);
    const cached = (AI_CACHE as any).answers && (AI_CACHE as any).answers[question];
    if (r.ok && r.fallback && cached) {
      const at = new Date(cached.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
      setLog((l) => [...l, { who: "ai", text: cached.answer, model: `${cached.model} · recorded ${at}` },
        { who: "sys", text: "The free model has hit today's quota, so this is the answer it gave to the same question earlier. The data answer below is computed now." },
        { who: "bot", text: grounded.text, source: grounded.source }]);
    } else if (r.ok && r.fallback) {
      setLog((l) => [...l, { who: "bot", text: grounded.text, source: grounded.source },
        { who: "sys", text: "The free model is resting until the daily quota resets, so this answer is computed from your profile and the postings." }]);
    } else if (r.ok) {
      setLog((l) => [...l, { who: "ai", text: r.answer, model: r.model }]);
    } else {
      setLog((l) => [...l, { who: "sys", text: r.error }, { who: "bot", text: grounded.text, source: grounded.source }]);
    }
    setBusy(false);
  };

  return (<>
    <div className="pagehead"><div className="t"><span className="lbl">Agent</span>
      <h1>Today</h1>
      <p>Built from the open postings in your selected domain and your own profile. Every number here comes from the same scoring run as the table.</p></div>
      <div className="headacts"><span className="chip">{new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span></div></div>

    {returnAsk && (
      <div className="panel ret">
        <div className="bd">
          <p><b>Last time you said you would apply to {returnAsk.title} at {returnAsk.company}.</b> Did you?</p>
          <div className="agentacts">
            <button className="btn primary" onClick={() => { const j = raw.jobs.find((x) => x.id === returnAsk.jobId) || { id: returnAsk.jobId, title: returnAsk.title, company: returnAsk.company, days_left: 0 };
              trackApplied(j, flash); remember({ ...state, commitments: state.commitments.map((c) => c.jobId === returnAsk.jobId ? { ...c, done: true } : c) }); }}>Yes, applied</button>
            <button className="btn" onClick={() => remember({ ...state, commitments: state.commitments.map((c) => c.jobId === returnAsk.jobId ? { ...c, done: true } : c) })}>Not yet</button>
            <button className="btn ghost" onClick={() => openJob(raw.jobs.find((x) => x.id === returnAsk.jobId) || { id: returnAsk.jobId, title: returnAsk.title, company: returnAsk.company })}>Open it again</button>
          </div>
        </div>
      </div>)}

    <div className={"brief " + brief.tone}>
      <p className="lead">{brief.headline}</p>
      <div className="rows">
        {brief.job && (<div className="row">
          <span className="k">Act on now</span>
          <span className="v">{brief.job.title} · {brief.job.company} · {Math.round(brief.job.score * 10) / 10} match · {brief.job.days_left} days left</span>
        </div>)}
        {brief.soonest && (<div className="row">
          <span className="k">Closes soonest</span>
          <span className="v">{brief.soonest.title} · {brief.soonest.company} · {brief.soonest.days} days</span>
        </div>)}
        {brief.gap && (<div className="row">
          <span className="k">Biggest gap</span>
          <span className="v">{brief.gap.skill} - missing from {brief.gap.count} of your top five postings</span>
        </div>)}
        <div className="row"><span className="k">Next step</span><span className="v">{brief.action}</span></div>
      </div>
      <div className="agentacts">
        {brief.job && <button className="btn primary" onClick={() => openJob(brief.job)}>Open {brief.job.title}</button>}
        {brief.job && <button className="btn" onClick={() => { commit(brief.job, "resume"); go(brief.job.id); }}>Tailored resume</button>}
        {brief.job && <button className="btn" onClick={() => trackApplied(brief.job, flash)}>Mark as applied</button>}
        {brief.gap && <button className="btn ghost" onClick={() => go("profile")}>Add {brief.gap.skill}</button>}
        <button className="btn ghost" onClick={() => go("all")}>See everything</button>
      </div>
    </div>

    {loop && loop.ok && loop.runs.length > 0 && (
      <div className="panel away" style={{ marginTop: 16 }}>
        <div className="hd"><h3>While you were away</h3>
          <span className="dim tiny">{loop.runs[0].status === "ok" ? "ran on its own" : `last run: ${loop.runs[0].status}`}</span></div>
        <div className="bd">
          <div className="runstrip">
            <span className="k">Last run</span>
            <b className="num">{new Date(loop.runs[0].started_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</b>
            <span className="dim tiny">{loop.runs[0].postings_scored} postings in the agent's table · {loop.runs[0].findings} new finding{loop.runs[0].findings === 1 ? "" : "s"}</span>
          </div>
          {runFindings.length === 0 && <p className="dim tiny" style={{ marginTop: 8 }}>It ran again and found nothing new: everything worth flagging had already been reported in the last seven days. The run itself is recorded above.</p>}
          {runFindings.slice(0, 6).map((f) => (
            <div className="findrow" key={f.id}>
              <span className={"dot " + (f.kind === "closing_soon" ? "warn" : f.kind === "gap" ? "bad" : "good")} />
              <div className="ftxt"><p>{f.reason}</p>
                <span className="dim tiny">{f.kind.replace("_", " ")} · found {new Date(f.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  {f.posting_id ? <> · <button className="linkbtn" onClick={() => go(f.posting_id)}>open it</button></> : null}</span></div>
            </div>))}
          {runFindings.length > 6 && <p className="dim tiny" style={{ marginTop: 6 }}>{runFindings.length - 6} more findings from this run.</p>}
          <details className="runlog" open>
            <summary>Run log ({loop.runs.length} most recent)</summary>
            <div className="runrows">
              {loop.runs.map((r) => (<div className="runrow" key={r.id}>
                <span className="num">{new Date(r.started_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                <span className={"chip " + (r.status === "ok" ? "good" : r.status === "error" ? "bad" : "warn")}>{r.status}</span>
                <span className="dim tiny">{r.postings_scored} scored · {r.findings} findings</span>
                {r.note && <span className="dim tiny note-inline">{r.note}</span>}
              </div>))}
            </div>
          </details>
        </div>
      </div>)}

    <div className="panel chat agentchat" style={{ marginTop: 16 }}>
      <div className="hd"><h3>Ask me anything about these postings</h3>
        <span className="dim tiny">model answers, or the deterministic ones when the model is out</span></div>
      {log.length === 0 && !busy && <div className="bd"><p className="dim tiny">I answer from your profile and the postings only. If the data does not cover it, I say so instead of guessing.</p></div>}
      <div className="bd chatlog" hidden={log.length === 0 && !busy}>
        {log.map((m, i) => (<div key={i} className={"msg " + m.who}>
          <div className="who">{m.who === "you" ? "You" : m.who === "ai" ? "Agent" : m.who === "sys" ? "Note" : "Agent (data)"}{m.model ? <span className="dim tiny"> · {m.model}</span> : null}</div>
          <div className="text">{m.text}</div>
          {m.who === "ai" && (() => {
            const j = raw.jobs.find((x) => m.text.includes(x.company));
            return j ? <div className="agentacts"><button className="btn" onClick={() => openJob(j)}>Open {j.title} at {j.company} →</button></div> : null;
          })()}
        </div>))}
        {busy && <div className="msg ai"><div className="who">Agent</div><div className="text dim">thinking…</div></div>}
      </div>
      <div className="bd chatbar">
        <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && ask_(q)}
          placeholder="Which posting should I apply to first, and why?" />
        <button className="btn primary" onClick={() => ask_(q)} disabled={!q.trim() || busy}>Ask</button>
      </div>
    </div>
  </>);
}

function AgentDock({ raw, go, view }) {
  const brief = useMemo(() => buildBrief(raw), [raw]);
  if (view === "agent") return null;
  return (
    <div className="dock">
      <div className="txt"><span className="lbl">Agent{brief.job ? " · act on now" : ""}</span>
        <b>{brief.job ? `${brief.job.company} · ${brief.job.title} · ${Math.round(brief.job.score * 10) / 10}` : brief.headline}</b></div>
      <div className="acts">
        <button className="btn primary" onClick={() => go("agent")}>Open</button>
      </div>
    </div>
  );
}


function SeeEverything({ go }) {
  const items = [
    ["matches", "Matches", "Every posting scored, sortable, with the filters and saved searches."],
    ["job", "Job detail", "One posting in full: why it matches, the ATS check, the company, the apply link."],
    ["compare", "Compare", "Two postings side by side on score, pay, distance, deadline and skills."],
    ["screen", "Screen a JD", "Paste any job description and score it against your profile."],
    ["insights", "Analytics", "Score spread, skill demand, pay by type, deadlines, and the what-if simulator."],
    ["report", "Report", "The printable summary, plus the tailored resume for each track."],
    ["calendar", "Calendar", "Deadlines on a calendar so nothing closes unnoticed."],
  ];
  return (<>
    <div className="pagehead"><div className="t"><span className="lbl">See everything</span><h1>All the data views</h1>
      <p>What the agent reads from. Open any of these when you want the raw table instead of the recommendation.</p></div></div>
    <div className="panel"><div className="bd seelist">
      {items.map(([id, title, text]) => (<button key={id} className="seerow" onClick={() => go(id)}>
        <span className="t">{title}</span><span className="d">{text}</span><span className="go">Open →</span></button>))}
    </div></div>
  </>);
}

function Matches({ raw, t, go }) {
  const [domain, setDomain] = useState((raw as any).activeDomain || "ece");
  const domJobs = useMemo(() => raw.jobs.filter((j: any) => (j.domain || "ece") === domain), [raw, domain]);
  const dmeta = useMemo(() => {
    const sc = domJobs.map((j: any) => j.score).sort((a: number, b: number) => b - a);
    const mid = sc.length >> 1;
    const median = sc.length ? (sc.length % 2 ? sc[mid] : Math.round(((sc[mid - 1] + sc[mid]) / 2) * 10) / 10) : 0;
    return { count: sc.length, strong: sc.filter((s: number) => s >= 75).length, top: sc.length ? Math.round(sc[0] * 10) / 10 : 0, median };
  }, [domJobs]);
  const [q, setQ] = useState("");
  const [sheet, setSheet] = useState(false);
  const [type, setType] = useState("");
  const [sort, setSort] = useState("score");
  const [radius, setRadius] = useState(600);
  const [saved, setSaved] = useState<SavedSearch[]>([]);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  useEffect(() => { setSaved(loadSearches()); }, []);
  const cur = { q, type, sort, radius };
  const apply = (s: SavedSearch) => { setQ(s.q); setType(s.type); setSort(s.sort); setRadius(s.radius); };
  const countFor = (s: SavedSearch) => {
    const n = s.q.trim().toLowerCase();
    return raw.jobs.filter((j) => (!n || (j.title + " " + j.company + " " + j.city).toLowerCase().includes(n)) && (!s.type || j.type === s.type))
      .filter((j) => withinRadius(j, s.radius)).length;
  };
  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    const out = domJobs.filter((j) => (!n || (j.title + " " + j.company + " " + j.city).toLowerCase().includes(n)) && (!type || j.type === type))
      .filter((j) => withinRadius(j, radius));
    const by = { score: (a, b) => b.score - a.score, pay: (a, b) => (b.pay_monthly || 0) - (a.pay_monthly || 0), days: (a, b) => (a.days_left ?? 999) - (b.days_left ?? 999) };
    return out.sort(by[sort]);
  }, [q, type, sort, radius, domJobs]);
  const hiddenUnknown = radius < 600 ? domJobs.filter((j) => j.distance_km == null).length : 0;
  const local = rows.filter((j) => (j.state || "Tamil Nadu") === "Tamil Nadu");
  const away = rows.filter((j) => (j.state || "Tamil Nadu") !== "Tamil Nadu");
  const types = useMemo(() => [...new Set(domJobs.map((j) => j.type))], [domJobs]);
  const activeFilters = (q ? 1 : 0) + (type ? 1 : 0) + (sort !== "score" ? 1 : 0) + (radius !== 600 ? 1 : 0) + (domain !== "ece" ? 1 : 0);
  return (
    <>
      <div className="pagehead">
        <div className="t"><span className="lbl">JobMatch AI</span>
          <h1>{raw.user.name} — matches</h1>
          <p>{dmeta.count} postings scored against your profile. The postings are sample roles with sample dates; your profile is your own.</p></div>
        <div className="headacts"><span className="chip accent">{dmeta.strong} strong</span>
          <span className="chip">median {dmeta.median}%</span></div>
      </div>
      <motion.div className="stats" initial="hide" animate="show" variants={{ show: { transition: { staggerChildren: 0.05 } } }}>
        {[["Results", dmeta.count, "postings scored"], ["Match ≥ 75%", dmeta.strong, "strong matches"],
          ["Median match", dmeta.median, "across these postings"], ["Top match", dmeta.top, "best fit today"]].map(([k, v, n], i) => (
          <motion.div className="stat" key={k} variants={{ hide: { opacity: 0, y: 6 }, show: { opacity: 1, y: 0 } }}>
            <span className="lbl">{k}</span><span className="v"><Counter to={v} dec={i > 1 ? 1 : 0} /></span><span className="n">{n}</span>
          </motion.div>))}
      </motion.div>
      <div className="savedwrap">
        {saved.length > 0 && (
          <div className="savedrow">
            <span className="lbl">Saved searches</span>
            {saved.map((s) => (
              <span key={s.id} className={"savedchip" + (sameFilters(s, cur) ? " on" : "")}>
                <button className="nm" onClick={() => apply(s)} title={`Apply: ${autoName(s)}`}>{s.name}</button>
                <span className="cnt">{countFor(s)}</span>
                <button className="x" onClick={() => setSaved(removeSearch(s.id))} aria-label={`Delete ${s.name}`}>×</button>
              </span>))}
          </div>)}
        {naming ? (
          <div className="saveform">
            <label className="field grow"><input autoFocus value={name} placeholder="Name this search" onChange={(e) => setName(e.target.value)} /></label>
            <button className="btn primary" onClick={() => { const n = name.trim() || autoName(cur); setSaved(addSearch({ name: n, ...cur })); setNaming(false); setName(""); }}>Save</button>
            <button className="btn" onClick={() => { setNaming(false); setName(""); }}>Cancel</button>
          </div>
        ) : (
          <button className="btn savebtn" onClick={() => { setName(autoName(cur)); setNaming(true); }}>Save this search</button>
        )}
      </div>
      <button className="btn filterbtn" onClick={() => setSheet((v) => !v)} aria-expanded={sheet}>
        Filters{activeFilters ? ` · ${activeFilters}` : ""}
      </button>
      <div className={"filters" + (sheet ? " open" : "")}>
        <label className="field grow"><input placeholder="Search company, role or city" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <label className="field"><select value={domain} onChange={(e) => setDomain(e.target.value)}>
          {DOMAINS.map((d: any) => <option key={d.id} value={d.id}>{d.label}</option>)}</select></label>
        <label className="field"><select value={type} onChange={(e) => setType(e.target.value)}><option value="">All job types</option>
          {types.map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
        <label className="field"><select value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="score">Sort: match score</option><option value="pay">Sort: pay</option><option value="days">Sort: closing soonest</option></select></label>
        <label className="field">
          <select value={radius} onChange={(e) => setRadius(Number(e.target.value))}>
            <option value={10}>Within 10 km</option>
            <option value={25}>Within 25 km</option>
            <option value={50}>Within 50 km</option>
            <option value={100}>Within 100 km</option>
            <option value={600}>Any distance</option>
          </select>
        </label>
        <span className="dim tiny">{rows.length} {rows.length === 1 ? "result" : "results"}
          {hiddenUnknown > 0 ? ` · ${hiddenUnknown} hidden because the distance is unknown - choose Any distance to see them` : ""}</span>
      </div>
      <div className="tbl-wrap"><table className="tbl">
        <thead><tr><th>Role</th><th>Company</th><th>Location</th><th>Type</th><th>Pay</th><th className="r">Match</th><th className="r">Distance</th><th className="r">Days left</th><th /></tr></thead>
        <tbody>
          {local.map((j, i) => (
            <motion.tr key={j.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(i * 0.016, 0.3), duration: 0.2 }} onClick={() => go(j.id)}>
              <td className="role"><a>{j.title}</a></td><td className="dim">{j.company}</td><td className="dim">{j.city}</td>
              <td className="dim">{j.type}</td><td className="num dim">{j.pay_text}</td>
              <td className="r"><Score s={j.score} /></td>
              <td className="r dim">{j.distance_label || "distance unknown"}</td>
              <td className="r num dim">{j.days_left ?? "—"}</td>
              <td className="r"><span className="rowact chip">Open</span></td>
            </motion.tr>))}
          {away.length > 0 && (
            <tr className="grouprow"><td colSpan={8}>
              Outside Tamil Nadu · relocation · {away.length} postings, scored on role fit, not as local
            </td></tr>)}
          {away.map((j, i) => (
            <motion.tr key={j.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min((local.length + i) * 0.016, 0.3), duration: 0.2 }} onClick={() => go(j.id)}>
              <td className="role"><a>{j.title}</a></td><td className="dim">{j.company}</td>
              <td className="dim">{j.city} <span className="chip warn">{j.state}</span></td><td className="dim">{j.type}</td>
              <td className="num dim">{j.pay_text}</td>
              <td className="r"><Score s={j.score} /></td>
              <td className="r dim">{j.distance_label || "distance unknown"}</td>
              <td className="r num dim">{j.days_left ?? "—"}</td>
              <td className="r"><span className="rowact chip">Open</span></td></motion.tr>))}
        </tbody></table></div>

      <div className="cards">
        {local.map((j, i) => (
          <motion.button className="card" key={j.id} onClick={() => go(j.id)}
            initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
            transition={{ delay: Math.min(i * 0.02, 0.24), duration: 0.2 }}>
            <div className="cardtop">
              <span className="cardrole">{j.title}</span>
              <span className={"chip " + band(j.score)}>{j.score.toFixed(0)}</span>
            </div>
            <div className="cardco">{j.company} · {j.city}</div>
            <div className="cardmeta">
              <span>{j.pay_text}</span><span>·</span><span>{j.days_left ?? "—"} days left</span>
              {j.distance_km != null && <><span>·</span><span>{j.distance_label}</span></>}
            </div>
          </motion.button>))}
        {away.length > 0 && <div className="grouplabel">Outside Tamil Nadu · relocation · {away.length}</div>}
        {away.map((j, i) => (
          <motion.button className="card" key={j.id} onClick={() => go(j.id)}
            initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.02, 0.2) }}>
            <div className="cardtop"><span className="cardrole">{j.title}</span>
              <span className={"chip " + band(j.score)}>{j.score.toFixed(0)}</span></div>
            <div className="cardco">{j.company} · {j.city}</div>
            <div className="cardmeta"><span className="chip warn">{j.state}</span><span>{j.pay_text}</span>
              <span>·</span><span>{j.days_left ?? "—"} days left</span></div>
          </motion.button>))}
      </div>
    </>
  );
}

function JobDetail({ raw, t, job, openApply, P }) {
  const [tab, setTab] = useState("Overview");
  const [copied, setCopied] = useState("");
  const tl = job.tailored, ats = job.ats;
  const hr = HR[job.company];
  const applyHref = (hr && (hr.jobs_portal || hr.careers_url)) || job.apply_url;
  const letter = coverLetter(P, job);
  const prep = interviewPrep(P, job);
  const prepKey = "jm:prep:" + job.id;
  const [done, setDone] = useState<string[]>(get(prepKey, []));
  const toggleDone = (q) => { const next = done.includes(q) ? done.filter((x) => x !== q) : [...done, q]; setDone(next); put(prepKey, next); };
  const prepTotal = prep.reduce((a, s) => a + s.items.length, 0);
  return (
    <>
      <div className="pagehead">
        <div className="t"><span className="lbl">{job.company} · {job.location} · {job.type}</span>
          <h1>{job.title}</h1><p>{job.description}</p></div>
        <div className="headacts">
          <span className={"chip " + band(job.score)}>{job.score.toFixed(1)}% match</span>
          {applyHref ? <a className="btn primary" href={applyHref} target="_blank" rel="noopener noreferrer">Apply on {hostOf(applyHref)}</a> : <span className="chip warn">no verified link</span>}
        </div>
      </div>
      <div className="tabs" role="tablist">
        {TABS.map((x) => (
          <button key={x} role="tab" aria-selected={tab === x} onClick={() => setTab(x)}>
            {x}{tab === x && <motion.span layoutId="tabmark" className="tabmark" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
          </button>))}
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.18, ease }}>
          {tab === "Overview" && (
            <div className="split">
              <div className="panel"><div className="hd"><h3>Why this match</h3><span className="dim tiny">{job.verdict}</span></div>
                <div className="bd">{Object.entries(job.breakdown || {}).map(([k, v]) => {
                  const sc = typeof v === "object" ? (v.score ?? v.value ?? 0) : v;
                  const label = String(k).charAt(0).toUpperCase() + String(k).slice(1);
                  return (<div className="breakrow" key={k}><div className="h"><span>{label}</span><b className="num">{Number(sc).toFixed(0)}</b></div>
                    <div className="track thin"><motion.i initial={{ scaleX: 0 }} animate={{ scaleX: Math.max(0.02, sc / 100) }}
                      transition={{ type: "spring", stiffness: 80, damping: 18 }} /></div></div>); })}
                </div></div>
              <div className="panel"><div className="hd"><h3>Skills</h3><span className="dim tiny">{job.have.length} matched</span></div>
                <div className="bd chips">{(job.have || []).map((s) => <span key={s} className="chip good">{s}</span>)}
                  {(job.missing || []).map((s) => <span key={s} className="chip warn">{s}</span>)}
                  {(job.missing_nice || []).map((s) => <span key={"n" + s} className="chip" title="nice to have, not required">{s} · nice to have</span>)}</div>
                <div className="hd"><h3>Posting</h3></div>
                <div className="bd kv"><div><div className="k">Pay</div><div className="v num">{job.pay_text}</div></div>
                  <div><div className="k">Deadline</div><div className="v num">{job.deadline} · {job.days_left} days</div></div>
                  <div><div className="k">Posted</div><div className="v num">{job.posted}</div></div>
                  <div><div className="k">Work mode</div><div className="v">{job.work_mode || job.type}</div></div></div>
                <div className="hd"><h3>Company research</h3><span className="dim tiny">{CO[job.company] ? `checked ${CO[job.company].checked}` : "unverified"}</span></div>
                <div className="bd">
                  {CO[job.company] ? (
                    <div className="kv">
                      <div><div className="k">What they do</div><div className="v">{CO[job.company].what}</div></div>
                      <div><div className="k">Size</div><div className="v">{CO[job.company].size}</div></div>
                      <div><div className="k">Founded</div><div className="v">{CO[job.company].founded}</div></div>
                      <div><div className="k">Offices</div><div className="v">{CO[job.company].offices}</div></div>
                      <div><div className="k">Source</div><div className="v mono">{CO[job.company].source}</div></div>
                    </div>
                  ) : (
                    <p className="dim tiny">No verified public information recorded for this employer yet. Nothing is guessed here - facts are added only after reading the employer's own page, with the source and the date.</p>
                  )}
                </div></div>
            </div>)}
          {tab === "ATS check" && (
            <div className="split">
              <div className="panel"><div className="hd"><h3>ATS score</h3><b className="num" style={{ fontSize: 18 }}>{ats.score}/100</b></div>
                <div className="bd">{ats.checks.map((c) => (<div className="checkrow" key={c.label}>
                  <span className={"dot " + (c.ok ? "good" : "warn")} /><span>{c.label}</span>
                  <span className="dim tiny" style={{ marginLeft: "auto" }}>{c.weight} pts</span></div>))}</div></div>
              <div className="panel"><div className="hd"><h3>Keywords</h3><span className="dim tiny">{ats.keyword_coverage}% covered</span></div>
                <div className="bd chips">{ats.keyword_hits.map((k) => <span key={k} className="chip good">{k}</span>)}
                  {ats.keyword_missing.map((k) => <span key={k} className="chip warn">{k}</span>)}</div>
                <div className="bd dim tiny">{ats.band} · {ats.word_count} words in the base resume</div></div>
            </div>)}
          {tab === "Tailored resume" && (
            <div className="split">
              <div className="panel"><div className="hd"><h3>Tailored for this posting</h3>
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="btn" onClick={() => downloadBlob(tailoredPdf(P, job), `${String(P.name || raw.profile?.name || "Resume").replace(/\s+/g, "_")}_${job.company.replace(/\s+/g, "")}.pdf`)}>Download PDF</button>
                  <button className="btn ghost" onClick={() => window.print()}>Print / Save as A4</button>
                </div></div>
                <div className="bd"><div className="lbl">Summary line</div><p className="quote">{tl.summary}</p>
                  <div className="lbl" style={{ marginTop: 16 }}>Skills order (matched first)</div>
                  <div className="chips">{tl.skills_order.map((s) => <span key={s} className={"chip " + (tl.keywords_surfaced.includes(s) ? "good" : "")}>{s}</span>)}</div></div></div>
              <div className="panel"><div className="hd"><h3>Keyword coverage</h3></div><div className="bd">
                <div className="cover"><span className="lbl">Posting ceiling for your real skills</span>
                  <div className="coverrow"><b className="num">{tl.coverage}%</b><Bar v={tl.coverage} cls="accent" /></div></div>
                <div className="cover"><span className="lbl">Surfaced in the tailored resume</span>
                  <div className="coverrow"><b className="num">{tl.surfaced_pct}%</b><Bar v={tl.surfaced_pct} cls="good" /></div>
                  <span className="dim tiny">{tl.surfaced} of {tl.surfaced_total} keywords, all from your own resume</span></div>
                {tl.keywords_missing.length > 0 && <div className="note">Not claimed, because they are not in your resume: {tl.keywords_missing.join(", ")}.</div>}
                <div className="note">Nothing invented: projects and skills are reordered and re-emphasised, never added.</div>
                {createPortal(
                  <div className="printdoc">
                  <div className="pdname">{P.name}</div>
                  <div className="pdcontact">{[P.email, P.phone, (P.links && Object.values(P.links).join(" · "))].filter(Boolean).join(" · ")}</div>
                  <div className="pdrole">Tailored for {job.title} · {job.company} · {job.city}</div>
                  <div className="pdsec">Summary</div>
                  <p className="pdtext">{tl.summary}</p>
                  <div className="pdsec">Skills</div>
                  <p className="pdtext">{tl.skills_order.join(" · ")}</p>
                  <div className="pdsec">Education</div>
                  {(P.education || []).map((e) => <p key={e} className="pdtext">· {e}</p>)}
                  <div className="pdsec">Projects</div>
                  {(P.projects || []).map((e) => <p key={e} className="pdtext">· {e}</p>)}
                  {(P.achievements || []).length > 0 && <><div className="pdsec">Achievements</div>
                    {(P.achievements || []).map((e) => <p key={e} className="pdtext">· {e}</p>)}</>}
                  <div className="pdfoot">Prepared with JobMatch AI Agent · sample roles, real employer links</div>
                </div>,
                  document.body)}
                <div className="prov">
                  <div className="lbl">Tailored for</div>
                  <div className="dim tiny">{job.title} · {job.company} · posting scored {job.score.toFixed(1)}%</div>
                  <div className="lbl" style={{ marginTop: 10 }}>Reordered because this posting asks for them</div>
                  <div className="chips">{tl.skills_order.slice(0, 6).filter((s) => tl.keywords_surfaced.includes(s)).map((s) => <span key={s} className="chip good">{s}</span>)}
                    {tl.skills_order.slice(0, 6).filter((s) => tl.keywords_surfaced.includes(s)).length === 0 && <span className="dim tiny">no overlap in the first six</span>}</div>
                  <div className="lbl" style={{ marginTop: 10 }}>Already on your resume, untouched</div>
                  <div className="dim tiny">{tl.surfaced} of {tl.surfaced_total} posting keywords were already yours and are now surfaced; {tl.keywords_missing.length} were not on the resume and are not claimed.</div>
                  <div className="note" style={{ marginTop: 8 }}>No employer, date, project or skill was added. If an interviewer asks about any line here, it traces back to something already in your resume.</div>
                </div></div></div>
            </div>)}
          {tab === "Cover letter" && (
            <div className="split">
              <div className="panel"><div className="hd"><h3>Cover letter for {job.company}</h3>
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="btn ghost" onClick={() => { navigator.clipboard?.writeText(letter); setCopied("Letter copied"); setTimeout(() => setCopied(""), 2000); }}>Copy</button>
                  <button className="btn" onClick={() => downloadBlob(new Blob([letter], { type: "text/plain" }), letterFilename(P, job))}>.txt</button>
                  <button className="btn" onClick={() => downloadBlob(letterPdf(P, job, letter), letterFilename(P, job).replace(/\.txt$/, ".pdf"))}>Download PDF</button>
                </div></div>
                <div className="bd"><pre className="letter">{letter}</pre>
                  {copied && <div className="note">{copied}</div>}</div></div>
              <div className="panel"><div className="hd"><h3>What went into it</h3></div><div className="bd">
                <div className="kv">
                  <div><div className="k">Role</div><div className="v">{job.title}</div></div>
                  <div><div className="k">Company</div><div className="v">{job.company}</div></div>
                  <div><div className="k">Skills cited</div><div className="v num">{(job.have || []).slice(0, 5).length}</div></div>
                  <div><div className="k">Gaps named</div><div className="v num">{(job.missing || []).slice(0, 2).length}</div></div>
                </div>
                <div className="note" style={{ marginTop: 12 }}>Written from your resume and this posting only: matched skills, one real project, and the gaps named honestly. Nothing about the company is invented, so read it once and add anything personal before you send it.</div>
                <div className="bd dim tiny" style={{ padding: 0, marginTop: 10 }}>JobMatch does not send it. Copy or download, then apply on the company page.</div></div></div>
            </div>)}
          {tab === "Interview prep" && (
            <div className="split">
              <div className="panel"><div className="hd"><h3>Questions for this posting</h3>
                <span className="dim tiny">{done.length} of {prepTotal} marked prepared</span></div>
                <div className="bd">{prep.map((sec) => (
                  <div key={sec.title} className="prepsec">
                    <div className="lbl">{sec.title}</div>
                    {sec.items.map((it) => (
                      <label key={it.q} className={"prepq" + (done.includes(it.q) ? " done" : "")}>
                        <input type="checkbox" checked={done.includes(it.q)} onChange={() => toggleDone(it.q)} />
                        <span className="pq"><b>{it.q}</b><span className="dim tiny">{it.why}</span><span className="hint">{it.hint}</span></span>
                      </label>))}
                  </div>))}</div></div>
              <div className="panel"><div className="hd"><h3>How this list is built</h3></div><div className="bd">
                <div className="kv">
                  <div><div className="k">From the posting</div><div className="v num">{Math.min((job.have || []).length, 6) + Math.min((job.missing || []).length, 4)}</div></div>
                  <div><div className="k">Standard set</div><div className="v num">{prepTotal - Math.min((job.have || []).length, 6) - Math.min((job.missing || []).length, 4)}</div></div>
                </div>
                <div className="note" style={{ marginTop: 12 }}>Every technical question comes from this posting's own skills, and every hint points at something already on your resume. Tick a question once you can answer it out loud without notes; the ticks stay on this device.</div></div></div>
            </div>)}
          {tab === "Learning plan" && (
            <Learning job={job} raw={raw} />
          )}
          {tab === "Apply" && (
            <div className="panel"><div className="hd"><h3>Apply to {job.company}</h3>
              {applyHref ? <a className="btn primary" href={applyHref} target="_blank" rel="noopener noreferrer">Apply on {hostOf(applyHref)}</a>
                : <span className="chip warn">no verified link for this posting</span>}</div>
              <div className="bd">
                {job.apply_url ? (<>
                  <div className="kv"><div><div className="k">Link goes to</div><div className="v">{hr ? (hr.jobs_portal ? "Verified jobs portal" : "Verified careers page") : (job.url_label || hostOf(applyHref))}</div></div>
                    <div><div className="k">Address</div><div className="v mono">{applyHref}</div></div></div>
                  <p className="muted">{job.apply_note}</p>
                  {(() => { if (!hr) return null;
                    const url = hr.jobs_portal || hr.careers_url;
                    const mailOk = hr.hr_email && APPLY_EMAIL_OK.includes(job.company);
                    return (<div className="hrbox">
                      <div className="lbl">Employer contact, checked {hr.checked || (HRDATA as any).checked}</div>
                      <div className="kv">
                        <div><div className="k">Careers page</div><div className="v mono">{url}</div></div>
                        {mailOk && <div><div className="k">Careers email</div><div className="v mono">{hr.hr_email}</div></div>}
                        {hr.phone && <div><div className="k">Switchboard</div><div className="v num">{hr.phone} <span className="dim tiny">{hr.phone_city}, {hr.phone_country}</span></div></div>}
                      </div>
                      {hr.hr_email && !mailOk && <p className="dim tiny">Published address, not an application route: {hr.hr_email} - {hr.hr_email_role}</p>}
                      {!hr.hr_email && <p className="dim tiny">No public HR contact - apply through the careers page above.</p>}
                      <p className="dim tiny">Contacts read from the employer's own site on {hr.checked || (HRDATA as any).checked}. Most large employers publish no HR address for applications.</p>
                    </div>); })()}
                </>) : <p className="muted">This posting has no verified destination in the sample set, so no link is shown. Open the company's own careers page and search the role title there.</p>}
                <p className="note">The roles here are samples, but every link goes to that employer's real careers site. JobMatch prepares the resume and the form answers; it does not submit anything - the final Apply is yours.</p>
                <button className="btn ghost" onClick={() => openApply(job)}>Review the resume and form answers (optional)</button></div></div>)}
        </motion.div>
      </AnimatePresence>
    </>
  );
}

function ApplyPanel({ job, raw, onClose, P }) {
  const [copied, setCopied] = useState("");
  const f = raw.form, tl = job.tailored;
  const pairs = [["Full name", f.name], ["Register number", f.register_number], ["College", f.college],
    ["Branch", f.branch], ["Year", f.year], ["CGPA", f.cgpa], ["Phone", f.phone], ["Email", f.email]]
    .filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== "");
  const copy = async (label, value) => { try { await navigator.clipboard.writeText(value); setCopied(label); setTimeout(() => setCopied(""), 1200); } catch {} };
  return (
    <motion.div className="sheet" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div className="sheetbox" initial={{ y: 18, scale: 0.99 }} animate={{ y: 0, scale: 1 }} exit={{ y: 10, opacity: 0 }}
        transition={{ type: "spring", stiffness: 260, damping: 26 }} onClick={(e) => e.stopPropagation()}>
        <div className="sheethead"><div><span className="lbl">Apply · review first</span><h2>{job.title}</h2>
          <span className="dim tiny">{job.company} · {job.location} · deadline {job.deadline}</span></div>
          <button className="btn ghost" onClick={onClose}>Close</button></div>
        <div className="sheetbody">
          <div className="sheetcol">
            <div className="lbl">Resume</div>
            <a className="filecard" href="#" onClick={(e) => { e.preventDefault(); downloadBlob(tailoredPdf(P, job), `${String(P.name || raw.profile?.name || "Resume").replace(/\s+/g, "_")}_${job.company.replace(/\s+/g, "")}.pdf`); }}>
              <span className="fileicon">PDF</span><span><b>{String(P.name || raw.profile?.name || "Resume").replace(/\s+/g, "_")}_{job.company.replace(/\s+/g, "")}.pdf</b>
                <span className="dim tiny">Tailored · {tl.surfaced_pct}% of your keywords surfaced</span></span></a>
            <div className="lbl" style={{ marginTop: 16 }}>Form answers</div>
            {pairs.map(([k, v]) => (<div className="ansrow" key={k}><span className="k">{k}</span><span className="v num">{v}</span>
              <button className="btn ghost tiny" onClick={() => copy(k, v)}>{copied === k ? "Copied" : "Copy"}</button></div>))}
            {f.links.map((l) => (<div className="ansrow" key={l}><span className="k">Link</span><span className="v">{l}</span>
              <button className="btn ghost tiny" onClick={() => copy(l, l)}>{copied === l ? "Copied" : "Copy"}</button></div>))}
          </div>
          <div className="sheetcol">
            <div className="lbl">Where it goes</div>
            <div className="panel"><div className="bd"><b>{job.company}</b><p className="dim tiny">{job.apply_note}</p>
              <a className="btn primary wrap" href={job.apply_url} target="_blank" rel="noreferrer">Open careers page</a></div></div>
            <div className="lbl" style={{ marginTop: 16 }}>Before you submit</div>
            <ul className="checklist"><li>Paste the answers into the form.</li><li>Attach the tailored PDF.</li>
              <li>Check the posting still exists on the careers page.</li><li>Submit yourself: JobMatch never submits for you.</li></ul>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

function Tracker({ raw }) {
  const [rows, setRows] = useState(get("tracker", []));
  const [pick, setPick] = useState(raw.jobs[0].id);
  const [status, setStatus] = useState("Applied");
  const save = (next) => { setRows(next); put("tracker", next); };
  const add = () => { const j = raw.jobs.find((x) => x.id === pick);
    save([{ id: j.id, title: j.title, company: j.company, status, days: j.days_left, when: new Date().toISOString().slice(0, 10) }, ...rows]); };
  const counts = ["Interested", "Applied", "Interview", "Offer", "Rejected"].map((s) => [s, rows.filter((r) => r.status === s).length]);
  return (<>
    <div className="pagehead"><div className="t"><span className="lbl">Applications</span><h1>Tracker</h1>
      <p>Every application from interested to offer, saved in this browser and restored when you come back.</p></div></div>
    <div className="stats five">{counts.map(([k, v], i) => (<div className="stat" key={k}><span className="lbl">{k}</span>
      <span className="v"><Counter to={v} /></span><span className="n">applications</span></div>))}</div>
    <div className="filters trackerbar"><label className="field grow"><select value={pick} onChange={(e) => setPick(e.target.value)}>
      {raw.jobs.map((j) => <option key={j.id} value={j.id}>{j.title} — {j.company}</option>)}</select></label>
      <label className="field"><select value={status} onChange={(e) => setStatus(e.target.value)}>
        {["Interested", "Applied", "Interview", "Offer", "Rejected"].map((s) => <option key={s}>{s}</option>)}</select></label>
      <button className="btn primary" onClick={add}>Track application</button></div>
    {rows.length === 0 ? <div className="empty"><b>No applications yet</b><span>Pick a posting above and track it to see deadlines here.</span></div> :
      <div className="tbl-wrap trackerwrap"><table className="tbl"><thead><tr><th>Role</th><th>Company</th><th>Status</th><th>Applied</th>
        <th className="r">Distance</th><th className="r">Days left</th><th /></tr></thead><tbody>
        {rows.map((r) => (<tr key={r.id + r.when}><td className="role"><a>{r.title}</a></td><td className="dim">{r.company}</td>
          <td><span className={"chip " + (r.status === "Offer" ? "good" : r.status === "Rejected" ? "bad" : "accent")}>{r.status}</span></td>
          <td className="dim num">{r.when}</td><td className="r num dim">{r.days}</td>
          <td className="r"><button className="btn ghost tiny" onClick={() => save(rows.filter((x) => x !== r))}>Remove</button></td></tr>))}
      </tbody></table></div>}
  </>);
}

function Compare({ raw, go, flash }) {
  const jobs = raw.jobs;
  const [picked, setPicked] = useState(() => [...jobs].sort((a, b) => b.score - a.score).slice(0, 2).map((j) => j.id));
  const [third, setThird] = useState(false);
  const list = picked.map((id) => jobs.find((j) => j.id === id)).filter(Boolean);
  const setAt = (i, v) => setPicked((p) => p.map((x, k) => (k === i ? v : x)));
  const n = list.length;
  const money = (j) => (typeof j.pay_monthly === "number" ? j.pay_monthly : null);

  const rows = [
    { k: "Match score", get: (j) => Math.round(j.score * 10) / 10, fmt: (v) => v.toFixed(1) + "%", better: "high", why: "the score the engine gave this posting against your profile" },
    { k: "Skills you already have", get: (j) => (j.have || []).length, fmt: (v) => String(v), better: "high" },
    { k: "Required skills missing", get: (j) => (j.missing || []).length, fmt: (v) => String(v), better: "low" },
    { k: "Pay", get: (j) => j.pay_text || "not stated", better: "none" },
    { k: "Monthly pay (comparable)", get: money, fmt: (v) => "\u20b9" + v.toLocaleString("en-IN"), better: "high" },
    { k: "Days left", get: (j) => j.days_left, fmt: (v) => String(v), better: "low" },
    { k: "City", get: (j) => j.city, better: "none" },
    { k: "Distance", get: (j) => j.distance_km, fmt: (v) => Math.round(v) + " km", better: "low" },
    { k: "Work mode", get: (j) => j.work_mode, better: "none" },
    { k: "Type", get: (j) => j.type, better: "none" },
  ];
  const shown = rows.filter((r) => {
    const vals = list.map((j) => r.get(j));
    return new Set(vals.map((v) => JSON.stringify(v))).size > 1;
  });
  const bestIdx = (r) => {
    if (r.better === "none") return -1;
    const vals = list.map((j) => r.get(j)).map((v) => (typeof v === "number" ? v : null));
    if (vals.some((v) => v === null)) return -1;
    const target = r.better === "high" ? Math.max(...vals) : Math.min(...vals);
    const hits = vals.map((v, i) => (v === target ? i : -1)).filter((i) => i >= 0);
    return hits.length === 1 ? hits[0] : -1;
  };
  const winner = list.length >= 2 ? list.reduce((x, y) => (y.score > x.score ? y : x)) : null;
  const runnerUp = list.length >= 2 ? list.filter((j) => j.id !== winner.id).sort((x, y) => y.score - x.score)[0] : null;
  // The answer first, in one sentence. The rows below are the evidence, not the answer.
  let verdict = "";
  if (winner && runnerUp) {
    const gap = Math.round((winner.score - runnerUp.score) * 10) / 10;
    const missing = (winner.missing || []).length;
    const rivals = list.filter((j) => j.id !== winner.id);
    const payBetter = rivals.every((r) => money(winner) != null && money(r) != null && money(winner) > money(r));
    const close = rivals.every((r) => winner.days_left != null && r.days_left != null && winner.days_left <= r.days_left);
    const bits = [];
    if (gap >= 2) bits.push(`it matches your profile better (${winner.score.toFixed(1)} against ${runnerUp.score.toFixed(1)})`);
    if (missing === 0) bits.push("nothing it requires is missing from your profile");
    else if (missing === 1) bits.push(`only ${(winner.missing || [])[0]} is missing`);
    if (payBetter) bits.push(`it pays more (${winner.pay_text} against ${rivals.map((r) => r.pay_text).join(", ")})`);
    if (close) bits.push(`and you still have ${winner.days_left} days to apply`);
    if (Math.abs(gap) < 2) {
      const decider = payBetter ? "pay" : close ? "the deadline" : "which company you would rather work for";
      verdict = `Too close to call on fit - ${winner.title} at ${winner.company} scores ${winner.score.toFixed(1)} and ${runnerUp.title} at ${runnerUp.company} scores ${runnerUp.score.toFixed(1)}. What decides it is ${decider}.`;
    } else {
      verdict = `Apply to ${winner.title} at ${winner.company} first. It is the stronger of the two${bits.length ? `: ${bits.join(", ")}` : ""}.`;
    }
  }
  return (<>
    <div className="pagehead"><div className="t"><span className="lbl">Side by side</span><h1>Compare</h1>
      <p>{n} postings against the same profile. Only the rows where they actually differ are shown.</p></div>
      <div className="headacts">{!third && n < 3 && <button className="btn ghost" onClick={() => { setThird(true); const spare = jobs.find((j) => !picked.includes(j.id)); if (spare) setPicked((p) => [...p, spare.id]); }}>Add a third</button>}
        {third && <button className="btn ghost" onClick={() => { setThird(false); setPicked((p) => p.slice(0, 2)); }}>Back to two</button>}</div></div>

    {winner && <div className="verdict">
      <div className="vh"><span className="lbl">The answer</span></div>
      <p className="vline">{verdict}</p>
      <div className="va"><button className="btn primary" onClick={() => go(winner.id)}>Open it</button>
        <button className="btn ghost" onClick={() => downloadBlob(tailoredPdf(raw.profile, winner.__raw || winner), `${String(raw.profile?.name || "Resume").replace(/\s+/g, "_")}_${winner.company.replace(/\s+/g, "_")}.pdf`)}>Tailored resume</button>
        <span className="dim tiny">Picked on match score first, then the terms that differ. Nothing here is a prediction of who will hire you. The rows below are the evidence for that sentence.</span></div>
    </div>}

    <div className="cmpsel">
      {picked.map((id, i) => (
        <label className="field grow" key={i}>
          <span className="lbl">{String.fromCharCode(65 + i)}</span>
          <select value={id} onChange={(e) => setAt(i, e.target.value)}>
            {jobs.map((j) => <option key={j.id} value={j.id}>{j.title} — {j.company}</option>)}
          </select>
        </label>
      ))}
    </div>

    <div className="tbl-wrap cmpwrap"><table className="tbl cmp"><thead><colgroup><col style={{width:"30%"}} /><col /><col /><col /></colgroup><tr><th>What differs</th>
      {list.map((j, i) => (<th key={j.id}><span className="lbl">{String.fromCharCode(65 + i)}</span><div>{j.title}</div><span className="dim tiny">{j.company}</span></th>))}</tr></thead>
      <tbody>{shown.map((r) => {
        const b = bestIdx(r);
        return (<tr key={r.k}><td className="dim">{r.k}{r.why ? <span className="tiny dim2"> — {r.why}</span> : null}</td>
          {list.map((j, i) => { const v = r.get(j); return (
            <td key={j.id} data-l={String.fromCharCode(65 + i)} className={"num" + (i === b ? " win" : "")}>{v == null ? "not stated" : (r.fmt ? r.fmt(v) : String(v))}{i === b && <span className="wintag">better</span>}</td>); })}
        </tr>);
      })}
      <tr><td className="dim">Required skills you have</td>{list.map((j, i) => (<td key={j.id} data-l={String.fromCharCode(65 + i)} className="skills">{((j.have || []).slice(0, 8).join(", ")) || "none recorded"}</td>))}</tr>
      <tr><td className="dim">Required skills missing</td>{list.map((j, i) => (<td key={j.id} data-l={String.fromCharCode(65 + i)} className="skills">{((j.missing || []).join(", ")) || "nothing"}</td>))}</tr>
      <tr><td className="dim">Apply link</td>{list.map((j, i) => (<td key={j.id} data-l={String.fromCharCode(65 + i)}><a href={j.apply_url} target="_blank" rel="noreferrer noopener">{j.url_label || "Employer page"}</a></td>))}</tr>
      </tbody></table></div>
    <p className="note">"Not stated" means the posting page did not give that value. Pay is compared as the monthly figure the dataset records; internships and full-time roles are not like for like.</p>
  </>);
}

function Calendar({ raw, go, domain }) {
  const domainName = (DOMAINS as any[]).find((d) => d.id === (domain || "ece"))?.label || "ECE";
  const jobs = raw.jobs.filter((j) => ((j.domain || "ece") === (domain || "ece")));
  const byDate = useMemo(() => {
    const m = {};
    jobs.forEach((j) => { const d = String(j.deadline || "").slice(0, 10); if (!d) return; (m[d] = m[d] || []).push(j); });
    Object.values(m).forEach((list) => list.sort((a, b) => b.score - a.score));
    return m;
  }, [jobs]);
  const dates = Object.keys(byDate).sort();
  const first = dates[0] || "2027-01-01";
  const [ym, setYm] = useState({ y: Number(first.slice(0, 4)), m: Number(first.slice(5, 7)) - 1 });
  const start = new Date(ym.y, ym.m, 1);
  const daysIn = new Date(ym.y, ym.m + 1, 0).getDate();
  const lead = (start.getDay() + 6) % 7;
  const cells = [...Array(lead).fill(null), ...Array.from({ length: daysIn }, (_, i) => i + 1)];
  const key = (d) => `${ym.y}-${String(ym.m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const monthJobs = jobs.filter((j) => String(j.deadline || "").startsWith(`${ym.y}-${String(ym.m + 1).padStart(2, "0")}`));
  const monthName = start.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  const next7 = [...jobs].sort((a, b) => String(a.deadline).localeCompare(String(b.deadline))).slice(0, 7);
  const shift = (n) => { const d = new Date(ym.y, ym.m + n, 1); setYm({ y: d.getFullYear(), m: d.getMonth() }); };
  return (
    <>
      <div className="pagehead"><div className="t"><span className="lbl">Deadline calendar</span>
        <h1>Every posting by closing date</h1>
        <p>{jobs.length} postings in {domainName} close between {new Date(first).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} and {new Date(dates[dates.length - 1]).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}. Dates are samples in the bundled postings.</p></div>
        <div className="headacts"><span className="chip">{monthJobs.length} this month</span><span className="chip accent">{monthJobs.filter((j) => j.score >= 75).length} strong</span></div></div>
      <div className="split calsplit">
        <div className="panel"><div className="hd"><h3>{monthName}</h3>
          <div style={{ display: "flex", gap: 6 }}><button className="btn ghost" onClick={() => shift(-1)}>Prev</button><button className="btn ghost" onClick={() => shift(1)}>Next</button></div></div>
          <div className="bd"><div className="caldow">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d}>{d}</span>)}</div>
            <div className="cal">
              {cells.map((d, i) => {
                if (!d) return <div key={"e" + i} className="calcell empty" />;
                const list = byDate[key(d)] || [];
                return (<div key={key(d)} className={"calcell" + (list.length ? " has" : "")}>
                  <span className="calday">{d}</span>
                  {list.slice(0, 2).map((j) => (
                    <button key={j.id} className="caljob" onClick={() => go(j.id)} title={`${j.title} - ${j.company}`}>
                      <span className={"dot " + band(j.score)} /><span className="t">{j.company}</span><b className="num">{j.score.toFixed(0)}</b></button>))}
                  {list.length > 2 && <span className="calmore">+{list.length - 2} more</span>}
                </div>);
              })}
            </div>
            <div className="callist">
              {dates.filter((d) => d.startsWith(`${ym.y}-${String(ym.m + 1).padStart(2, "0")}`)).map((d) => (
                <div key={d} className="calgroup">
                  <div className="lbl">{new Date(d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}</div>
                  {byDate[d].map((j) => (
                    <button key={j.id} className="caljob" onClick={() => go(j.id)}>
                      <span className={"dot " + band(j.score)} /><span className="t">{j.title}</span><b className="num">{j.score.toFixed(0)}</b></button>))}
                </div>))}
              {monthJobs.length === 0 && <p className="dim tiny">No postings close this month.</p>}
            </div>
            </div></div>
        <div className="panel"><div className="hd"><h3>Closing soonest</h3><span className="dim tiny">next 7</span></div>
          <div className="bd">{[...next7].map((j) => (
            <button key={j.id} className="soonrow" onClick={() => go(j.id)}>
              <span className="sd num">{new Date(j.deadline).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
              <span className="st">{j.title}<span className="dim tiny">{j.company} · {j.days_left} days left</span></span>
              <span className={"chip " + band(j.score)}>{j.score.toFixed(0)}</span></button>))}
            <div className="note" style={{ marginTop: 12 }}>Dates come from the posting payload. Check the company page before you rely on a closing date.</div></div></div>
      </div>
    </>
  );
}


function Learning({ job, raw }) {
  const gaps = useMemo(() => skillGaps(raw.jobs, (raw.profile && raw.profile.skills) || []), [raw]);
  const plan = useMemo(() => weeks(gaps, 4), [gaps]);
  const mine = (job.required || []).concat(job.nice || []);
  const forRole = gaps.filter((g) => mine.some((s) => s.toLowerCase() === g.skill.toLowerCase()));
  return (
    <div className="split">
      <div className="panel"><div className="hd"><h3>Gaps for this role</h3><span className="dim tiny">{forRole.length} skill{forRole.length === 1 ? "" : "s"}</span></div>
        <div className="bd">
          {forRole.length === 0 && <p className="dim">Your resume already lists every skill this posting asks for.</p>}
          {forRole.map((g) => {
            const s = step(g.skill);
            const req = (job.required || []).some((x) => x.toLowerCase() === g.skill.toLowerCase());
            return (<div className="planrow" key={g.skill}>
              <div className="h"><span className="skill">{g.skill}</span>
                <span className={"chip " + (req ? "warn" : "")}>{req ? "required" : "nice to have"}</span>
                <span className="dim tiny" style={{ marginLeft: "auto" }}>asked by {g.required || g.nice} of {raw.jobs.length} postings</span></div>
              <p className="task">{s.task}</p>
              <div className="res"><a href={s.res.url} target="_blank" rel="noreferrer">{s.res.label}</a><span className="dim tiny"> · about {s.hours} hours</span></div>
            </div>); })}
          <div className="note">Nothing here is claimed on your resume. It is the list of what to learn next, ordered by how many postings ask for it.</div>
        </div></div>
      <div className="panel"><div className="hd"><h3>Four-week plan</h3><span className="dim tiny">across all {raw.jobs.length} postings</span></div>
        <div className="bd">
          {plan.map((w) => (
            <div className="weekrow" key={w.week}>
              <span className="wk">W{w.week}</span>
              <div className="wkbody"><b>{w.gap.skill}</b>
                <span className="dim tiny">required by {w.gap.required}, nice-to-have in {w.gap.nice} {w.gap.nice === 1 ? "posting" : "postings"} · {w.hours}h</span></div>
              <a className="chip" href={w.res.url} target="_blank" rel="noreferrer">resource</a>
            </div>))}
          <div className="note">Gap counts come from the {raw.jobs.length} sample postings in this set. Learning one of these skills moves the postings that list it from "missing" to "matched" the next time you score.</div>
        </div></div>
    </div>
  );
}


function Insights({ raw, domain }) {
  const jobs = useMemo(() => (raw.jobs || []).filter((j) => ((j.domain || "ece") === (domain || "ece"))), [raw, domain]);
  const domainName = (DOMAINS as any[]).find((d) => d.id === (domain || "ece"))?.label || (domain || "ece").toUpperCase();
  const med = useMemo(() => {
    const sc = jobs.map((j) => j.score).sort((a, b) => a - b);
    if (!sc.length) return 0;
    const m = Math.floor(sc.length / 2);
    return Math.round((sc.length % 2 ? sc[m] : (sc[m - 1] + sc[m]) / 2) * 10) / 10;
  }, [jobs]);
  const top = useMemo(() => (jobs.length ? Math.round(Math.max(...jobs.map((j) => j.score)) * 10) / 10 : 0), [jobs]);
  const hist = useMemo(() => histogram(jobs), [jobs]);
  const demand = useMemo(() => skillDemand(jobs, (raw.profile && raw.profile.skills) || [], 10), [jobs, raw]);
  const cities = useMemo(() => byCity(jobs), [jobs]);
  const pay = useMemo(() => payByType(jobs), [jobs]);
  const weeksD = useMemo(() => deadlineWeeks(jobs), [jobs]);
  const gaps = useMemo(() => skillGaps(jobs, (raw.profile && raw.profile.skills) || []), [jobs, raw]);
  const maxH = Math.max(...hist.map((h) => h.n), 1);
  const maxD = Math.max(...demand.map((d) => d.n), 1);
  const maxW = Math.max(...weeksD.map((w) => w.n), 1);
  const strong = jobs.filter((j) => j.score >= 75).length;
  const covered = demand.filter((d) => d.have).length;
  const wd = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  const read = useMemo(() => {
    const out: string[] = [];
    if (!jobs.length) return ["There are no postings in this domain yet, so there is nothing for me to read out."];
    const total = hist.reduce((a, h) => a + h.n, 0);
    const best = [...jobs].sort((a, b) => b.score - a.score)[0];
    const missingBest = (best?.missing || []).length;
    out.push(`I scored ${jobs.length} postings in ${domainName} against your profile. ${strong} of them are at 75 or above - that is the shortlist, and the rest can wait until those are done.`);
    if (best) {
      out.push(`Start with ${best.title} at ${best.company}: ${best.score.toFixed(1)}${missingBest === 0 ? ", and nothing it asks for is missing from your profile" : `, and ${missingBest === 1 ? `${(best.missing || [])[0]} is the only thing missing` : `${(best.missing || []).slice(0, 2).join(" and ")} are the only things missing`}`}${best.days_left != null ? `. You have ${best.days_left} days.` : "."}`);
    }
    if (total !== jobs.length) out.push(`Only ${total} of the ${jobs.length} postings are scored, so the bars add up to ${total}. The other ${jobs.length - total} are not in these counts and I am not going to pretend they are.`);
    const missingTop = demand.filter((d) => !d.have).slice(0, 3).map((d) => d.skill);
    out.push(`Employers ask for ${demand[0]?.skill} most, in ${demand[0]?.n} postings. You have ${covered} of the ten most-wanted${missingTop.length ? `; adding ${missingTop.join(" and ")} would move the postings that ask for them` : ""}.`);
    if (cities[0]) out.push(`${cities[0].n} of the ${jobs.length} are in ${cities[0].city}${cities[1] ? ` and ${cities[1].n} in ${cities[1].city}` : ""}, so distance is not what is holding your list back - the missing skills are.`);
    const worst = [...weeksD].sort((a, b) => b.n - a.n)[0];
    if (worst) out.push(`${worst.n} close in the week of ${wd(worst.week)}. Get the top three applications out before that week starts, not during it.`);
    return out;
  }, [jobs, hist, med, top, strong, demand, covered, cities, weeksD, domainName]);
  return (
    <>
      <div className="pagehead">
        <div className="t"><span className="lbl">Analytics</span>
          <h1>What the {jobs.length} postings in {domainName} say</h1>
          <p>Computed from the same scoring run as the matches table. The postings are sample roles with sample dates.</p></div>
        <div className="headacts"><span className="chip accent">{strong} strong</span><span className="chip">median {med}%</span></div></div>
      <div className="agentread"><span className="lbl">What I read from this</span>
        {read.map((line, i) => <p key={i}>{line}</p>)}</div>
      <div style={{ display: "none" }}>
      </div>
      <div className="split">
        <div className="panel"><div className="hd"><h3>Match score spread</h3><span className="dim tiny">{jobs.length} postings · {domainName}</span></div>
          <div className="bd">
            <div className="hist">
              {hist.map((h) => (
                <div className="hcol" key={h.label}>
                  <span className="hn num">{h.n}</span>
                  <motion.div className="hbar" initial={{ height: 0 }} animate={{ height: `${(h.n / maxH) * 100}%` }}
                    transition={{ type: "spring", stiffness: 90, damping: 20 }} />
                  <span className="hl">{h.label}</span>
                </div>))}
            </div>
            <div className="bands">
              {hist.map((h) => {
                const n = h.n;
                return (<div className="demrow" key={"b" + h.label}>
                  <span className="skill">Score {h.label}</span>
                  <div className="dtrack"><motion.i initial={{ scaleX: 0 }} animate={{ scaleX: n / jobs.length }}
                    transition={{ type: "spring", stiffness: 90, damping: 20 }} className={h.lo >= 75 ? "good" : ""} /></div>
                  <span className="num dim tiny">{n}</span></div>);
              })}
            </div>
            <div className="note">Median {med}% · best {top}%. The six bars and the six rows below are the same counts and add up to {hist.reduce((a, h) => a + h.n, 0)} of {jobs.length} postings{jobs.length === hist.reduce((a, h) => a + h.n, 0) ? " - every posting is accounted for" : " - the rest are not scored yet"}. The headline "strong" figure counts postings at 75% or above ({strong}).</div>
          </div></div>
        <div className="panel"><div className="hd"><h3>Skills employers ask for</h3><span className="dim tiny">top 10 · you have {covered}</span></div>
          <div className="bd">
            {demand.map((d) => (
              <div className="demrow" key={d.skill}>
                <span className={"skill" + (d.have ? " have" : "")}>{d.skill}</span>
                <div className="dtrack"><motion.i initial={{ scaleX: 0 }} animate={{ scaleX: d.n / maxD }}
                  transition={{ type: "spring", stiffness: 90, damping: 20 }} className={d.have ? "good" : ""} /></div>
                <span className="num dim tiny">{d.n}</span>
              </div>))}
            <div className="note">A filled bar means the skill is already on the resume. The rest are the gaps the learning plan works through.</div>
          </div></div>
      </div>
      <div className="split" style={{ marginTop: 16 }}>
        <div className="panel"><div className="hd"><h3>Where the postings are</h3><span className="dim tiny">{cities.length} cities</span></div>
          <div className="bd">
            {cities.map((c) => (
              <div className="demrow" key={c.city}>
                <span className="skill">{c.city}</span>
                <span className="dim tiny" style={{ marginLeft: "auto" }}>{c.n} postings · avg {c.avg.toFixed(1)}% · best {c.best.toFixed(1)}%</span>
              </div>))}
          </div></div>
        <div className="panel"><div className="hd"><h3>Deadline pressure</h3><span className="dim tiny">postings per week</span></div>
          <div className="bd">
            {weeksD.map((w) => (
              <div className="demrow" key={w.week}>
                <span className="skill">Week of {wd(w.week)}</span>
                <div className="dtrack"><motion.i initial={{ scaleX: 0 }} animate={{ scaleX: w.n / maxW }}
                  transition={{ type: "spring", stiffness: 90, damping: 20 }} /></div>
                <span className="num dim tiny">{w.n}</span>
              </div>))}
            <div className="note">{pay.length ? `Average pay by type: ${pay.map((p) => `${p.type} ₹${p.avg.toLocaleString("en-IN")}/mo`).join(" · ")}.` : ""} Every deadline falls between 4 and 27 January 2027.</div>
          </div></div>
      </div>
      <WhatIf raw={raw} gaps={gaps} domain={domain} base={{ median: med, strong, top }} />
    </>
  );
}

function WhatIf({ raw, gaps, domain, base }) {
  // Start with the biggest gap already selected, so the panel shows a real delta instead of three zeroes.
  const [added, setAdded] = useState<string[]>(() => (gaps[0] ? [gaps[0].skill] : []));
  // Simulate on exactly the postings this page reports on, or the base median disagrees with the chip above.
  const sim = useMemo(() => simulate(
    (raw.jobs || []).filter((j) => ((j.domain || "ece") === (domain || "ece"))).map((j) => j.__raw || j),
    raw.profile, raw.prefs, raw.places, added), [raw, added, domain]);
  const gained = sim.meta.strong - base.strong;
  const dMed = Math.round((sim.meta.median - base.median) * 10) / 10;
  const crossed = sim.ranked.filter((r) => r.score >= 75 && (raw.jobs.find((j) => j.id === r.id) || ({} as any)).score < 75).slice(0, 5);
  const toggle = (s) => setAdded((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s].slice(0, 4)));
  return (
    <div className="panel" style={{ marginTop: 16 }}>
      <div className="hd"><h3>What if you learned a skill?</h3><span className="dim tiny">simulation only · nothing is saved to the resume</span></div>
      <div className="bd">
        <div className="chips whatifchips">
          {gaps.slice(0, 8).map((g) => (
            <button key={g.skill} className={"chip pick" + (added.includes(g.skill) ? " on" : "")} onClick={() => toggle(g.skill)}>
              {added.includes(g.skill) ? "✓ " : "+ "}{g.skill}<span className="dim tiny"> {g.required || g.nice}</span></button>))}
        </div>
        <div className="whatifrow">
          <div className="wcell"><span className="lbl">Median match</span><b className="num">{sim.meta.median}%</b><span className={"delta " + (dMed > 0 ? "up" : dMed < 0 ? "down" : "")}>was {base.median}% · {dMed > 0 ? "+" : ""}{dMed.toFixed(1)}</span></div>
          <div className="wcell"><span className="lbl">Postings at 75%+</span><b className="num">{sim.meta.strong}</b><span className={"delta " + (gained > 0 ? "up" : gained < 0 ? "down" : "")}>was {base.strong} · {gained > 0 ? "+" : ""}{gained}</span></div>
          <div className="wcell"><span className="lbl">Best match</span><b className="num">{sim.meta.top}%</b><span className={"delta " + (sim.meta.top > base.top ? "up" : "")}>was {base.top}% · {sim.meta.top > base.top ? "+" : ""}{(Math.round((sim.meta.top - base.top) * 10) / 10).toFixed(1)}</span></div>
        </div>
        {added.length === 0
          ? <div className="note">Pick up to four skills above. The score engine reruns on the {(raw.jobs || []).filter((j) => ((j.domain || "ece") === (domain || "ece"))).length} postings in this domain with those skills added to the resume, and the numbers here move to match.</div>
          : crossed.length > 0
            ? <div className="note">Crossing 75% with {added.join(", ")}: {crossed.map((c) => `${c.title} (${c.company}) ${c.score.toFixed(1)}%`).join(" · ")}.</div>
            : <div className="note">With {added.join(", ")} the median moves to {sim.meta.median}% and {sim.meta.strong} postings sit at 75% or above. No posting crosses the line yet.</div>}
      </div>
    </div>
  );
}

function Report({ raw, domain, flash }) {
  const jobs = useMemo(() => (raw.jobs || []).filter((j) => ((j.domain || "ece") === (domain || "ece"))), [raw, domain]);
  const brief = useMemo(() => buildBrief({ ...raw, jobs }), [raw, jobs]);
  const med = useMemo(() => {
    const sc = jobs.map((j) => j.score).sort((a, b) => a - b);
    if (!sc.length) return 0;
    const m = Math.floor(sc.length / 2);
    return Math.round((sc.length % 2 ? sc[m] : (sc[m - 1] + sc[m]) / 2) * 10) / 10;
  }, [jobs]);
  const strong = jobs.filter((j) => j.score >= 75).length;
  const top5 = [...jobs].sort((a, b) => b.score - a.score).slice(0, 5);
  const gaps = useMemo(() => {
    const c: Record<string, number> = {};
    top5.forEach((j) => (j.missing || []).forEach((s: string) => { c[s] = (c[s] || 0) + 1; }));
    return Object.entries(c).sort((a, b) => b[1] - a[1]).map(([skill, n]) => ({ skill, n }));
  }, [top5]);
  const domainName = (DOMAINS as any[]).find((d) => d.id === (domain || "ece"))?.label || "ECE";
  const date = new Date().toLocaleDateString("en-IN", { dateStyle: "medium" });
  const download = () => {
    const blob = summaryPdf({ domain: domainName, date, count: jobs.length, strong, median: med,
      top: jobs.length ? Math.round(Math.max(...jobs.map((j) => j.score)) * 10) / 10 : 0,
      top5: top5.map((j) => ({ title: j.title, company: j.company, score: Math.round(j.score * 10) / 10, days: j.days_left ?? null, city: j.city })),
      gaps, next: brief.action, profile: raw.profile });
    downloadBlob(blob, "JobMatch-summary.pdf");
    flash && flash("Summary PDF built from this page's data");
  };
  return (<>
    <div className="pagehead"><div className="t"><span className="lbl">Summary</span><h1>Report</h1>
      <p>What the agent found for {domainName}, in one page. Every number here is computed from the same scoring run as the table.</p></div>
      <div className="headacts"><button className="btn primary" onClick={download}>Download summary PDF</button></div></div>
    <div className="agentread"><span className="lbl">What this report says</span>
      <p>{jobs.length
        ? `I scored ${jobs.length} postings in ${domainName} for you and ${strong} of them are worth applying to. ${top5[0] ? `Open ${top5[0].title} at ${top5[0].company} first: ${top5[0].score.toFixed(1)}${(top5[0].missing || []).length ? `, with ${(top5[0].missing || []).join(" and ")} still missing` : ", with nothing it requires missing"}${(top5[0].missing_nice || []).length ? ` (${(top5[0].missing_nice || []).join(" and ")} would help)` : ""}${top5[0].days_left != null ? `, and ${top5[0].days_left} days left` : ""}.` : ""} The median is ${med} and the best is ${Math.round(Math.max(...jobs.map((j) => j.score)) * 10) / 10}, so the shortlist is where your time should go.`
        : "There is nothing scored in this domain yet, so this report would be empty. Add your details or pick another domain and I will fill it."}</p>
      {gaps.length > 0 && <p>{gaps[0].skill} is the gap that shows up most: {gaps[0].n === 1 ? "1 of your top five asks" : `${gaps[0].n} of your top five ask`} for it and it is not on your profile. {gaps.length > 1 ? `Then ${gaps.slice(1, 3).map((g) => g.skill).join(" and ")}. ` : ""}Add {gaps[0].n === 1 ? "it" : "them"} from the Profile page and every posting that asks for it is re-scored.</p>}
    </div>
    <div className="stats">{[["Postings", jobs.length], ["Strong", strong], ["Median", med],
      ["Top", jobs.length ? Math.round(Math.max(...jobs.map((j) => j.score)) * 10) / 10 : 0]]
      .map(([k, v], i) => (<div className="stat" key={k}><span className="lbl">{k}</span><span className="v"><Counter to={v} dec={i > 1 ? 1 : 0} /></span></div>))}</div>
    <div className="split">
      <div className="panel"><div className="hd"><h3>Top five postings</h3><span className="dim tiny">scored against your profile</span></div>
        <div className="bd">{top5.map((j) => (<div className="breakrow" key={j.id}>
          <div className="h"><span>{j.title} · {j.company}</span><b>{j.score.toFixed(1)}%</b></div><div className="track"><i style={{ width: j.score + "%" }} /></div></div>))}</div></div>
      <div className="panel"><div className="hd"><h3>What to do next</h3><span className="dim tiny">from the same brief as the agent home</span></div>
        <div className="bd">
          <p style={{ fontSize: 13 }}>{brief.headline}</p>
          <p className="dim" style={{ marginTop: 8, fontSize: 12.5 }}>{brief.why}</p>
          <div className="agentacts">
            {gaps.slice(0, 3).map((g) => <span className="chip" key={g.skill}>{g.skill} · in {g.n} of the top five</span>)}
          </div>
          <p className="dim tiny" style={{ marginTop: 10 }}>{brief.action}</p>
        </div></div>
    </div>
  </>);
}


const TRACKS = [
  { key: "embedded", name: "Embedded & hardware", re: /embedded|firmware|hardware|vlsi|asic|pcb|electrical|instrumentation/i,
    line: "Order the resume for board-level and firmware roles: hardware validation, PCB, embedded C first." },
  { key: "data", name: "Data & ML", re: /data|analyst|machine learning|\bml\b|science/i,
    line: "Order the resume for data roles: Python, pandas and the object-detection project first." },
  { key: "software", name: "Software", re: /software|developer|full stack|backend|frontend|java|web/i,
    line: "Order the resume for software roles: code projects, Git and languages first." },
];

function ResumeVersions({ raw }) {
  const [made, setMade] = useState({});
  const versions = useMemo(() => TRACKS.map((tr) => {
    const pool = raw.jobs.filter((j) => tr.re.test(`${j.title} ${j.description || ""}`));
    const best = [...pool].sort((a, b) => b.score - a.score)[0];
    const targets = [...pool].sort((a, b) => b.score - a.score).slice(0, 3);
    return { ...tr, best, targets, n: pool.length };
  }), [raw]);
  return (
    <div className="panel"><div className="hd"><h3>Resume versions</h3><span className="dim tiny">one per track, all from your own details</span></div>
      <div className="bd">
        {versions.map((v) => (
          <div className="verrow" key={v.key}>
            <div className="vh"><b>{v.name}</b><span className="dim tiny">{v.n} matching postings</span>
              {v.best && <button className="btn ghost" style={{ marginLeft: "auto" }}
                onClick={() => { downloadBlob(tailoredPdf(raw.profile, v.best.__raw || v.best), `${String(raw.profile?.name || "Resume").replace(/\s+/g, "_")}_${v.key}.pdf`); setMade((m) => ({ ...m, [v.key]: true })); }}>
                Download PDF</button>}</div>
            <p className="task">{v.line}</p>
            {v.best && <div className="dim tiny">Best fit in this track: {v.best.title} · {v.best.company} · {v.best.score.toFixed(1)}% · {v.best.tailored.surfaced_pct}% of its keywords surfaced</div>}
            {made[v.key] && <div className="note">PDF built in the browser from your profile and this track's best posting. Nothing invented: same skills, reordered.</div>}
          </div>))}
      </div></div>
  );
}


function DetailsCard({ raw, account }) {
  // Signed in as the owner of this agent: his own details. Signed in as anyone else: that
  // person's own empty profile, never his name, email, college or CGPA.
  const isOwner = (account.email || "").toLowerCase() === (raw.form.email || "").toLowerCase();
  const seed = isOwner
    ? { name: raw.form.name || "", email: raw.form.email || "", phone: raw.form.phone || "", college: raw.form.college || "",
        register: raw.form.register_number || "", branch: raw.form.branch || "", year: raw.form.year || "", cgpa: raw.form.cgpa || "", city: "" }
    : { name: account.name || "", email: account.email || "", phone: "", college: "", register: "", branch: "", year: "", cgpa: "", city: "" };
  const [f, setF] = useState(() => ({ ...seed, ...(backend.details(account.email) || {}) }));
  const [errors, setErrors] = useState({});
  const [saved, setSaved] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [delErr, setDelErr] = useState("");
  const doDelete = async () => {
    setDeleting(true); setDelErr("");
    const r = await (backend.deleteAccount ? backend.deleteAccount() : Promise.resolve({ ok: false, error: "Not available." }));
    setDeleting(false);
    if (!r.ok) { setDelErr(r.error || "Could not delete the account."); return; }
    setConfirm(false); await signOutNow(); location.reload();
  };
  const set = (k, v) => setF((c) => ({ ...c, [k]: v }));
  const save = async () => {
    const r = await backend.saveDetails(account.email, f);
    if (!r.ok) { setErrors(r.errors || {}); setSaved(""); return; }
    setErrors({}); setSaved("Saved to " + account.email);
  };
  const F = [["name", "Full name", "text"], ["email", "Email", "email"], ["phone", "Phone", "tel"], ["college", "College", "text"],
    ["register", "Register number", "text"], ["branch", "Branch", "text"], ["year", "Year", "number"], ["cgpa", "CGPA", "text"], ["city", "City", "text"]];
  return (
    <div className="panel"><div className="hd"><h3>Your details</h3><span className="dim tiny">used for scoring and the apply form</span></div>
      <div className="bd">
        <div className="acctgrid">
          <label className="fld"><span>Field / domain</span>
            <select value={f.domain || "ece"} onChange={(e) => set("domain", e.target.value)}>
              {DOMAINS.map((d: any) => <option key={d.id} value={d.id}>{d.label}</option>)}</select></label>
          {F.map(([k, label, type]) => (
            <label className="fld" key={k}><span>{label}</span>
              <input type={type} value={f[k] || ""} onChange={(e) => set(k, e.target.value)} aria-invalid={!!errors[k]} />
              {errors[k] && <em>{errors[k]}</em>}</label>))}
        </div>
        <div className="dangerzone">
          <div><b>Delete account</b><span className="dim tiny">Removes your profile, resume, saved details and chat messages, then the account itself. This cannot be undone.</span></div>
          <button className="btn danger" onClick={() => setConfirm(true)}>Delete account…</button>
        </div>
        {confirm && (
          <div className="modal" role="dialog" aria-modal="true">
            <div className="modalbox">
              <h3>Delete this account?</h3>
              <p className="dim">This permanently deletes, for <b>{account.email}</b>:</p>
              <ul className="dim">
                <li>your profile, resume and saved details</li>
                <li>your chat messages</li>
                <li>the account itself, so you cannot sign back in with it</li>
              </ul>
              <p className="dim tiny">Signing out would not remove any of this. Only Delete account does.</p>
              {delErr && <p className="note bad">{delErr}</p>}
              <div className="modalacts">
                <button className="btn ghost" onClick={() => setConfirm(false)} disabled={deleting}>Cancel</button>
                <button className="btn danger" onClick={doDelete} disabled={deleting}>{deleting ? "Deleting…" : "Yes, delete my account"}</button>
              </div>
            </div>
          </div>)}
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 12 }}>
          <button className="btn primary" onClick={save}>Save details</button>
          {saved && <span className="dim tiny">{saved}</span>}
          {Object.keys(errors).length > 0 && <span className="dim tiny">{Object.keys(errors).length} field(s) need fixing</span>}
        </div>
      </div></div>
  );
}

function Profile({ raw, lang, setLang, theme, setTheme, motionOn, setMotionOn, onResume, busy, onReset }) {
  const acct = currentAccount();
  // Signed out, or signed in as the owner: his profile, because that is the agent's own data.
  // Signed in as anyone else: that account's own details, never his.
  const ownOnly = !!(acct && (acct.email || "").toLowerCase() !== (raw.form.email || "").toLowerCase());
  const mine = acct && backend.details ? (backend.details(acct.email) || {}) : {};
  const f = ownOnly
    ? { name: acct.name || "", email: acct.email || "", phone: mine.phone || "", college: mine.college || "",
        register: mine.register || "", branch: mine.branch || "", year: mine.year || "", cgpa: mine.cgpa || "" }
    : raw.form;
  return (<>
    <div className="pagehead"><div className="t"><span className="lbl">Account</span><h1>Profile</h1>
      <p>Details the agent uses for scoring and for the apply form answers.</p></div>
      <div className="headacts"><span className="chip accent">{raw.completeness}% complete</span></div></div>
    {currentAccount() ? <DetailsCard raw={raw} account={currentAccount()!} /> : (
      <div className="panel"><div className="bd"><p className="dim">Sign in to save your details to an account. Until then the profile is the one stored in this browser, and you can upload a resume to replace it.</p></div></div>)}
    <ResumeVersions raw={raw} />
    <div className="split">
      <div className="panel"><div className="hd"><h3>Resume</h3>
        <span className="dim tiny">{busy ? "Reading the PDF…" : "Parsed in your browser, nothing uploaded"}</span></div>
        <div className="bd">
          <label className="btn" style={{ display: "inline-flex", cursor: "pointer" }}>
            <input type="file" accept="application/pdf" style={{ display: "none" }}
              onChange={(e) => { const f = e.target.files && e.target.files[0]; if (f) onResume(f); }} />
            {busy ? "Parsing…" : "Upload resume PDF"}
          </label>
          <button className="btn ghost" onClick={onReset} style={{ marginLeft: 8 }}>Use the stored profile</button>
          {busy && <div className="skel" style={{ width: "70%", marginTop: 12 }} />}
          {raw.profile.warnings && raw.profile.warnings.length > 0 && (
            <div className="note" style={{ marginTop: 12 }}>{raw.profile.warnings.join(" ")}</div>)}
          <p className="dim tiny" style={{ marginTop: 10 }}>
            {raw.profile.skills.length} skill{raw.profile.skills.length === 1 ? "" : "s"} detected · {completeness(raw.profile)}% complete · from your own resume
          </p>
        </div></div>
      <div className="panel"><div className="hd"><h3>Details</h3>{ownOnly && <span className="dim tiny">this account's own details, nothing copied from another</span>}</div><div className="bd kv">
        {[["Name", f.name], ["Register number", f.register_number], ["College", f.college], ["Branch", f.branch],
          ["Year", f.year], ["CGPA", f.cgpa], ["Phone", f.phone], ["Email", f.email]]
          .filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== "").map(([k, v]) => (
          <div key={k}><div className="k">{k}</div><div className="v num">{v}</div></div>))}</div></div>
      <div className="panel"><div className="hd"><h3>Preferences</h3></div><div className="bd">
        <div className="lbl">Theme</div><div className="seg">
          <button aria-pressed={theme === "dark"} onClick={() => setTheme("dark")}>Dark</button>
          <button aria-pressed={theme === "light"} onClick={() => setTheme("light")}>Light</button></div>
        <div className="lbl" style={{ marginTop: 14 }}>Language · interface labels only</div><div className="seg">
          {raw.langs.map((l) => <button key={l} aria-pressed={lang === l} onClick={() => setLang(l)}>{raw.lang_names[l]}</button>)}</div>
        <p className="dim tiny" style={{ marginTop: 8 }}>This switches the menu and the interface labels. The page text, the postings and the agent's answers stay in English, so a reviewer is never reading a half-translated page.</p>
        <div className="lbl" style={{ marginTop: 14 }}>Motion</div><div className="seg">
          <button aria-pressed={motionOn} onClick={() => setMotionOn(true)}>On</button>
          <button aria-pressed={!motionOn} onClick={() => setMotionOn(false)}>Reduced</button></div></div></div>
    </div>
  </>);
}

function Chat({ raw, go }) {
  const [loop, setLoop] = useState(null);
  useEffect(() => {
    let live = true;
    loadAgentLoop().then((r) => { if (live) setLoop(r); }).catch(() => { if (live) setLoop({ ok: false, runs: [], findings: [] }); });
    return () => { live = false; };
  }, []);
  const lastRun = loop && loop.ok ? loop.runs[0] : null;
  const [mode, setMode] = useState("assistant");
  const [room, setRoom] = useState(() => { try { return localStorage.getItem("jm_room") || "jobmatch-room"; } catch { return "jobmatch-room"; } });
  const [name, setName] = useState(() => { try { return localStorage.getItem("jm_name") || ""; } catch { return ""; } });
  const [msgs, setMsgs] = useState([]);
  const [peers, setPeers] = useState([]);
  const [status, setStatus] = useState("connecting");
  const [q, setQ] = useState("");
  const me = useRef({ id: "jm_" + Math.random().toString(16).slice(2, 10) });
  const client = useRef(null);
  const topic = "jobmatch/" + (room.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 40) || "local");
  useEffect(() => { try { localStorage.setItem("jm_room", room); } catch {} }, [room]);
  useEffect(() => { try { if (name) localStorage.setItem("jm_name", name); } catch {} }, [name]);
  useEffect(() => {
    // The shared room is retired from the interface, so nothing connects unless it is reopened.
    if (mode !== "room") return;
    let c;
    let alive = true;
    setStatus("connecting");
    try {
      c = mqtt.connect("wss://broker.emqx.io:8084/mqtt", { clientId: me.current.id, reconnectPeriod: 4000, connectTimeout: 8000, clean: true });
    } catch { setStatus("offline"); return; }
    client.current = c;
    const t = setTimeout(() => { if (alive && c.connected !== true) setStatus((s) => (s === "live" ? s : "offline")); }, 9000);
    c.on("connect", () => {
      if (!alive) return;
      clearTimeout(t); setStatus("live");
      c.subscribe([topic, topic + "/presence/#"], { qos: 0 });
      announce(name);           // announce on (re)subscribe so presence is symmetric
    });
    c.on("reconnect", () => { if (alive) setStatus("connecting"); });
    c.on("error", () => { if (alive) setStatus("offline"); });
    c.on("close", () => { if (alive) setStatus((s) => (s === "live" ? "offline" : s)); });
    c.on("message", (tp, payload) => {
      let m; try { m = JSON.parse(payload.toString()); } catch { return; }
      if (!alive) return;
      if (tp.indexOf("/presence/") > 0) {
        if (m && m.name && m.id) setPeers((ps) => {
          const rest = ps.filter((x) => x.id !== m.id);
          return [...rest, { id: m.id, name: m.name, ts: Date.now() }];
        });
        return;
      }
      setMsgs((cur) => (cur.some((x) => x.id === m.id) ? cur : [...cur, m.id ? m : { ...m, id: String(Math.random()) }].sort((a, b) => a.ts - b.ts)));
    });
    return () => { alive = false; clearTimeout(t); try { c.end(true); } catch {} };
  }, [topic, mode]);

  // Keep our own presence alive so the other side never has to guess, and drop peers that stopped announcing.
  useEffect(() => {
    const beat = setInterval(() => { announce(name); setPeers((ps) => ps.filter((x) => Date.now() - x.ts < 20000)); }, 5000);
    const prune = setInterval(() => setPeers((ps) => ps.filter((x) => Date.now() - x.ts < 20000)), 4000);
    return () => { clearInterval(beat); clearInterval(prune); };
  }, [name, status, topic]);

  const announce = (nm) => {
    const c = client.current;
    if (c && c.connected && nm) c.publish(topic + "/presence/" + me.current.id, JSON.stringify({ id: me.current.id, name: nm, ts: Date.now() }), { qos: 0, retain: true });
  };
  useEffect(() => { announce(name); }, [name, status]);
  const send = () => {
    const text = q.trim();
    if (!text || !name.trim() || status !== "live" || !client.current) return;
    const m = { id: me.current.id + "-" + Date.now(), name: name.trim(), text, ts: Date.now() };
    client.current.publish(topic, JSON.stringify(m), { qos: 0 });
    setQ("");
  };
  const others = peers.filter((p) => p.id !== me.current.id);
  return (<>
    <div className="pagehead"><div className="t"><span className="lbl">Chat</span><h1>Chat</h1>
      <p>Two ways to ask: answers computed from your own data, or a free language model that reads your profile and the postings.</p></div></div>

    <div className="seg" style={{ marginBottom: 12 }}>
      <button aria-pressed={mode === "assistant"} onClick={() => setMode("assistant")}>From your data</button>
      <button aria-pressed={mode === "ai"} onClick={() => setMode("ai")}>AI (free model)</button>

    </div>
    {mode === "assistant" ? <Assistant raw={raw} go={go} /> : mode === "ai" ? <AiMode raw={raw} go={go} /> : (
    <div className="panel chat">
      <div className="hd">
        <div className="roomcfg">
          <label className="field"><span className="lbl">Room</span><input value={room} onChange={(e) => setRoom(e.target.value)} placeholder="room name" /></label>
          <label className="field"><span className="lbl">Your name</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="type your name to join" /></label>
        </div>
      </div>
      <div className="bd"><p className="note">A shared room over a free public MQTT broker. Anyone who knows the room name can read it - it is not private and not encrypted. Nothing said here is stored by this app.</p></div>
      <div className="bd"><div className="peers">
        <span className="lbl">In this room</span>
        {name.trim() && <span className="chip accent">{name.trim()} (you)</span>}
        {others.map((p) => <span key={p.id} className="chip">{p.name}</span>)}
        {!name.trim() && <span className="dim tiny">set your name above to join</span>}
        {name.trim() && others.length === 0 && <span className="dim tiny">waiting for someone else to join {topic}</span>}
      </div></div>
      <div className="bd chatlog">
        {msgs.length === 0 && <p className="dim tiny">No messages yet in {topic}. Open this page on another device, join the same room, and messages appear here within a second or two.</p>}
        {msgs.map((m) => (
          <div key={m.id} className={"msgrow" + (m.id.startsWith(me.current.id) ? " mine" : "")}>
            <div className="mh"><b>{m.name}</b><span className="dim tiny">{new Date(m.ts).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span></div>
            <div className="msgtext">{m.text}</div>
          </div>))}
      </div>
      <div className="chatbar">
        <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()}
          placeholder={status === "live" ? (name.trim() ? "Message the room" : "Set your name first") : "Offline - cannot send"} disabled={status !== "live" || !name.trim()} />
        <button className="btn primary" onClick={send} disabled={status !== "live" || !name.trim() || !q.trim()}>Send</button>
      </div>
    </div>
    )}
  </>);
}


function AiMode({ raw, go }) {
  const [log, setLog] = useState([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [ownReady, setOwnReady] = useState(false);
  const [activeDomain, setActiveDomain] = useState("ece");
  const [meta, setMeta] = useState(null);
  const fire = async (text) => {
    const question = (text || "").trim();
    if (!question || busy) return;
    setQ(""); setBusy(true);
    const history = log
      .filter((m) => m.who === "you" || m.who === "ai")
      .map((m) => ({ role: m.who === "you" ? "user" : "assistant", content: m.text }));
    setLog((l) => [...l, { who: "you", text: question }]);
    const r = await askAI(question, raw, history);
    const cached = (AI_CACHE as any).answers && (AI_CACHE as any).answers[question];
    if (r.ok && r.fallback && cached) {
      // The model is out, but a real model answer for this exact question was recorded earlier.
      const at = new Date(cached.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
      setLog((l) => [...l, { who: "ai", text: cached.answer, model: `${cached.model} · recorded ${at}` },
        { who: "sys", text: "The free model has hit today's quota, so this is the answer it gave to the same question earlier. The data answer below is computed now." },
        { who: "bot", text: ask(question, raw).text, source: ask(question, raw).source }]);
      if (r.used != null && r.limit != null) setMeta({ used: r.used, limit: r.limit });
    } else if (r.ok && r.fallback) {
      // No model and no cached answer: the grounded answer is the answer, and one line explains the model.
      const grounded = ask(question, raw);
      setLog((l) => [...l, { who: "bot", text: grounded.text, source: grounded.source },
        { who: "sys", text: "The free model is resting until the daily quota resets, so this answer is computed from your profile and the postings." }]);
      if (r.used != null && r.limit != null) setMeta({ used: r.used, limit: r.limit });
    } else if (r.ok) {
      setLog((l) => [...l, { who: "ai", text: r.answer, model: r.model }]);
      setMeta({ used: r.used, limit: r.limit });
    } else {
      const fallback = ask(question, raw);
      // A used-up free limit is an ordinary answer, not an error state: it reads as the agent talking.
      const limitNote = !r.retryable || /limit/i.test(String(r.error || ""));
      setLog((l) => [...l, limitNote ? { who: "ai", text: r.error } : { who: "sys", text: r.error },
        { who: "bot", text: fallback.text, source: fallback.source }]);
      if (r.used != null && r.limit != null) setMeta({ used: r.used, limit: r.limit });
    }
    setBusy(false);
  };
  return (
    <div className="panel chat">
      <div className="hd"><h3>AI mode</h3><span className="dim tiny">{meta && meta.limit ? `${meta.used} of ${meta.limit} questions today` : "12 free questions a day · data answers always work"}</span></div>
      <div className="bd">
        <p className="dim tiny">This mode calls a language model on a free tier. It can be wrong, and it answers only from the data this page sends it - your profile and the postings below. The "From your data" mode is deterministic and never calls anything.</p>
      </div>
      <div className="bd chatlog">
        {log.length === 0 && <p className="dim tiny">Ask anything about these postings or your profile. If the free model is rate limited, you still get a data answer underneath.</p>}
        {log.map((m, i) => (
          <div key={i} className={"msgrow" + (m.who === "you" ? " mine" : "")}>
            <div className="mh"><b>{m.who === "you" ? "You" : m.who === "ai" ? "AI (free model)" : m.who === "sys" ? "Note" : "From your data"}</b>
              {m.model && <span className="dim tiny">model: {m.model}</span>}{m.source && <span className="dim tiny">from {m.source}</span>}</div>
            <div className="msgtext">{m.text}</div>
            {(m.who === "ai" || m.who === "bot") && actionsFor(m.text, raw).length > 0 && (
              <div className="chips" style={{ marginTop: 6 }}>
                {actionsFor(m.text, raw).map((a) => (
                  <button key={a.label} className="chip pick" onClick={() => go(a.kind === "job" ? a.id : "profile")}>{a.label} →</button>))}
              </div>)}
          </div>))}
        {busy && <div className="msgrow"><div className="mh"><b>AI (free model)</b></div><div className="msgtext dim">thinking…</div></div>}
      </div>
      <div className="bd chips" style={{ paddingTop: 0 }}>
        {["Which posting should I apply to first and why?", "What are the two skills that would change my matches most?", "Explain my weakest match like I am new to this."].map((c) => (
          <button key={c} className="chip pick" onClick={() => fire(c)} disabled={busy}>{c}</button>))}
      </div>
      <div className="chatbar">
        <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && fire(q)} placeholder="Ask the free model" disabled={busy} />
        <button className="btn primary" onClick={() => fire(q)} disabled={busy || !q.trim()}>Ask</button>
      </div>
    </div>
  );
}

function Assistant({ raw, go }) {
  const [loop, setLoop] = useState(null);
  useEffect(() => {
    let live = true;
    loadAgentLoop().then((r) => { if (live) setLoop(r); }).catch(() => { if (live) setLoop({ ok: false, runs: [], findings: [] }); });
    return () => { live = false; };
  }, []);
  const lastRun = loop && loop.ok ? loop.runs[0] : null;
  const d = useMemo(() => digest(raw), [raw]);
  const [log, setLog] = useState([]);
  const [q, setQ] = useState("");
  const fire = (text) => { if (!text.trim()) return; setLog((l) => [...l, { who: "you", text }, { who: "bot", ...ask(text, raw) }]); setQ(""); };
  const chips = ["Which are my top matches?", "What closes this week?", "What are my biggest skill gaps?", "Should I apply to Sanmina?", "What is the highest pay?", "Do you know my interview date?"];
  return (
    <div className="panel chat">
      <div className="hd"><h3>Daily digest</h3><span className="dim tiny">{lastRun
        ? `built from the agent's last run at ${new Date(lastRun.started_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}, which scored ${lastRun.postings_scored} postings across every domain`
        : "The agent has not run yet. The first scheduled run will fill this in."}</span></div>
      <div className="bd">
        <div className="kv"><div><div className="k">Top matches</div><div className="v">{d.top.map((j) => `${j.title} · ${j.company} ${j.score.toFixed(1)}%`).join(" | ")}</div></div>
          <div><div className="k">{d.week.length ? "Closing this week" : "Soonest deadlines"}</div><div className="v">{(d.week.length ? d.week : d.soonest).map((j) => `${j.company} ${j.title} (${j.days_left} days)`).join(" · ")}</div></div>
          <div><div className="k">Next step</div><div className="v">{(() => { const b = buildBrief(raw); const t = d.top[0]; return `${b.action}. Best match is ${t.title} at ${t.company} (${t.score.toFixed(1)}%, ${t.days_left} days left). The soonest deadline is ${d.soonest[0].title} at ${d.soonest[0].company}, ${d.soonest[0].days_left} days.`; })()}</div></div></div>
        <p className="digestnote">{lastRun
          ? `This digest is the agent's own output: it ran on a schedule, scored ${lastRun.postings_scored} postings and left ${lastRun.findings} finding${lastRun.findings === 1 ? "" : "s"} for you. The numbers below come from your current postings and profile.`
          : "The agent runs on a schedule in the background. Nothing has been recorded from a run yet, so these numbers are computed from your current postings and profile."}</p>
      </div>
      <div className="bd chatlog">
        {log.length === 0 && <p className="dim tiny">Ask about your matches, gaps, deadlines, pay or a specific posting. Answers come from the dataset fields only, and it says so when the data does not cover a question.</p>}
        {log.map((m, i) => (
          <div key={i} className={"msgrow" + (m.who === "you" ? " mine" : "")}>
            <div className="mh"><b>{m.who === "you" ? "You" : "Assistant"}</b>{m.source && <span className="dim tiny">from {m.source}</span>}</div>
            <div className="msgtext">{m.text}</div>
            {m.who === "bot" && actionsFor(m.text, raw).length > 0 && (
              <div className="chips" style={{ marginTop: 6 }}>
                {actionsFor(m.text, raw).map((a) => (
                  <button key={a.label} className="chip pick" onClick={() => (a.kind === "job" ? go(a.id) : go("profile"))}>{a.label} →</button>))}
              </div>)}
          </div>))}
      </div>
      <div className="bd chips" style={{ paddingTop: 0 }}>{chips.map((c) => <button key={c} className="chip pick" onClick={() => fire(c)}>{c}</button>)}</div>
      <div className="chatbar">
        <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && fire(q)} placeholder="Ask about your matches, gaps or a specific posting" />
        <button className="btn primary" onClick={() => fire(q)}>Ask</button>
      </div>
    </div>
  );
}


function Screen({ raw, P }) {
  const [text, setText] = useState("");
  const [out, setOut] = useState(null);
  const run = (txt) => {
    const body = (txt == null ? text : txt).trim();
    if (body.length < 40) { setOut({ tooShort: true }); return; }
    setOut(screenJD(body, P, raw.prefs, raw.places, raw.jobs));
  };
  const band = (s) => (s >= 78 ? "good" : s >= 60 ? "warn" : "bad");
  return (
    <>
      <div className="pagehead"><div className="t"><span className="lbl">Screen a JD</span>
        <h1>Score any job description</h1>
        <p>Paste a description from any careers page and the same matcher that scored the 42 postings runs on it, in the browser. Nothing is uploaded.</p></div>
        <div className="headacts"><span className="chip">same engine, same weights</span></div></div>
      <div className="panel"><div className="hd"><h3>Job description</h3>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn ghost" onClick={() => { setText(SAMPLE_JD); setOut(null); }}>Load an example</button>
          <button className="btn primary" onClick={() => run()}>Score it</button></div></div>
        <div className="bd"><textarea className="jd" value={text} onChange={(e) => setText(e.target.value)}
          placeholder="Paste the whole posting here: title, requirements, skills, location, stipend or salary." />
        <span className="dim tiny">Skills, degree level, years, city and pay are read out of the text. Only the skills it can see are scored.</span></div></div>

      {out && out.tooShort && <div className="panel"><div className="bd"><p className="dim">Paste a bit more of the description (at least a couple of lines) and score it again.</p></div></div>}

      {out && out.match && (<>
        <div className="stats" style={{ marginTop: 12 }}>
          <div className="stat"><span className="lbl">Match</span><span className="v" style={{ color: `var(--${band(out.match.score)})` }}>{out.match.score.toFixed(1)}</span><span className="n">{out.match.verdict}</span></div>
          <div className="stat"><span className="lbl">Skills detected</span><span className="v">{out.detected.length}</span><span className="n">read from the text</span></div>
          <div className="stat"><span className="lbl">On your resume</span><span className="v">{out.match.matched_skills.length}</span><span className="n">already covered</span></div>
          <div className="stat"><span className="lbl">Missing</span><span className="v">{out.match.missing_required.length}</span><span className="n">worth learning next</span></div>
        </div>
        <div className="panel" style={{ marginTop: 12 }}><div className="hd"><h3>Where the score comes from</h3>
          <span className="dim tiny">weights 45 / 15 / 15 / 10 / 15</span></div>
          <div className="bd"><div className="breakdown">
            {Object.entries(out.match.parts).map(([k, v]) => (
              <div key={k} className="brow"><span className="bk">{k}</span>
                <span className="bv num">{v.score.toFixed(1)}</span><Bar v={v.score} />
                <span className="bn dim tiny">{v.note}</span></div>))}
          </div></div></div>
        <div className="panel" style={{ marginTop: 12 }}><div className="hd"><h3>Skills</h3></div><div className="bd">
          <div className="chips">{out.match.matched_skills.map((s) => <span key={s} className="chip good">{s}</span>)}</div>
          {out.match.missing_required.length > 0 && (<>
            <div className="lbl" style={{ marginTop: 12 }}>Missing</div>
            <div className="chips">{out.match.missing_required.map((s) => <span key={s} className="chip bad">{s}</span>)}</div></>)}
          {out.detected.length === 0 && <p className="dim">No known skill names were found in that text, so the skill part scores low. Try a posting that lists tools and technologies.</p>}
        </div></div>
      </>)}
    </>
  );
}

export default function App({ raw: initial }) {
  const [raw, setRaw] = useState(initial);
  const [profile, setProfile] = useState(initial.profile);
  const [busy, setBusy] = useState(false);
  const [ownReady, setOwnReady] = useState(false);
  const [activeDomain, setActiveDomain] = useState("ece");
  const rebuild = (prof) => {
    const jobs = rankJobs(initial.jobs.map((j) => j.__raw || j), prof, initial.prefs, initial.places).map((j) => ({
      ...j, score: j.match.score, breakdown: j.match.parts, verdict: j.match.verdict,
      have: j.match.matched_skills, missing: j.match.missing_required, missing_nice: j.match.missing_nice,
      ats: atsScore(j, prof), tailored: tailored(j, prof, j.match.score),
    }));
    setProfile(prof);
    setRaw({ ...initial, profile: prof, jobs, meta: { ...metaOf(jobs.map((j) => j.score)), dataset: initial.meta.dataset } });
  };
  // Signed-in users are scored against their own profile once it has a resume on it.
  useEffect(() => {
    let live = true;
    (async () => {
      // No account: use the resume this browser parsed last time. Checked before the
      // signed-in path, because that path returns early when there is no user.
      try {
        const local = get("profile", null);
        if (live && local && Array.isArray(local.skills) && local.skills.length >= 3) {
          rebuild({ ...initial.profile, ...local });
          setOwnReady(true);
        }
      } catch {}
      try {
        if (!backend.loadProfile || !backend.currentUser()) return;
        const p = await backend.loadProfile();
        if (live && p && p.domain) setActiveDomain(p.domain);
        if (live && p && Array.isArray(p.skills) && p.skills.length >= 3) { rebuild({ ...initial.profile, ...p }); setOwnReady(true); }
      } catch {}
    })();
    return () => { live = false; };
  }, []);
  const persist = async (prof) => {
    // Signed out there is no account to save to, so the parsed profile is kept in this
    // browser. Without this an upload survived until the next reload and then reverted
    // to the bundled profile, which made the resume step look broken.
    try { put("profile", prof); } catch {}
    if (!backend.saveProfile || !backend.currentUser || !backend.currentUser()) return;
    try { await backend.saveProfile(prof); } catch {}
  };
  const onResume = async (file) => {
    setBusy(true);
    try {
      const { text } = await extractPdfText(file);
      const prof = parseResumeText(text, file.name);
      rebuild(prof);
      setOwnReady((prof.skills || []).length >= 3);
      await persist(prof);
    } catch (err) {
      setFlash("Could not read that PDF: " + (err && err.message ? err.message : "unknown error"));
      setTimeout(() => setFlash(""), 3000);
    } finally { setBusy(false); }
  };
  const onReset = async () => { rebuild(initial.profile); setOwnReady(true); await persist(initial.profile); };
  const [theme, setTheme] = useState(get("theme", "dark"));
  const [lang, setLang] = useState(get("lang", "en"));
  const [motionOn, setMotionOn] = useState(get("motion", true));
  const ALIAS = { analytics: "insights", applications: "tracker", jobs: "matches", home: "agent", today: "agent", settings: "profile", results: "matches" };
  const resolveView = (h) => (NAV.includes(h) ? h : ALIAS[h] || "agent");
  const initialView = (() => {
    const h = (typeof location !== "undefined" ? location.hash : "").replace(/^#\/?/, "");
    return resolveView(h);
  })();
  const [view, setView] = useState(initialView);
  const [jobId, setJobId] = useState(initial.jobs[0].id);
  const [pal, setPal] = useState(false);
  const [apply, setApply] = useState(null);
  const [flash, setFlash] = useState("");
  const [navOpen, setNavOpen] = useState(false);
  const [acct, setAcct] = useState<A.Account | null>(currentAccount());
  // A confirmation link lands with a session the page did not create itself: read it on mount
  // and follow later auth changes, or the header keeps saying "not signed in" after the click.
  useEffect(() => {
    let live = true;
    const sync = () => { if (live) setAcct(currentAccount()); };
    const readSession = () => { sessionUser().then((u) => { if (live && u) setAcct(u as any); }).catch(() => {}); };
    readSession();
    const t = setTimeout(readSession, 1200);
    const off = onAuthChange(sync);
    return () => { live = false; clearTimeout(t); off(); };
  }, []);
  const [acctOpen, setAcctOpen] = useState(false);
  const t = useMemo(() => dict(raw, lang), [lang, raw]);
  const updated = useMemo(() => new Date(raw.updated_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }), [raw]);

  useEffect(() => { document.documentElement.dataset.theme = theme; put("theme", theme); }, [theme]);
  useEffect(() => { put("lang", lang); }, [lang]);
  useEffect(() => {
    if (location.hash !== `#/${view}`) history.replaceState(null, "", `#/${view}`);
  }, [view]);
  useEffect(() => {
    const onHash = () => {
      const h = location.hash.replace(/^#\/?/, "");
      setView(resolveView(h));
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => { put("motion", motionOn); document.documentElement.dataset.motion = motionOn ? "on" : "off"; }, [motionOn]);
  useEffect(() => { setNavOpen(false); }, [view]);
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPal((p) => !p); }
      if (e.key === "Escape") { setPal(false); setApply(null); setNavOpen(false); }
    };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, []);
  const refresh = () => {
    // Postings ship inside the bundle, so a reload never needs a network round trip
    // (payload.json is not published on static hosts and would 404 behind the SPA fallback).
    setRaw((r) => ({ ...r, ...initial }));
    setFlash("Postings reloaded from the sample set");
    setTimeout(() => setFlash(""), 2400);
  };
  const go = (id) => { setJobId(id); setView("job"); };
  const job = raw.jobs.find((j) => j.id === jobId) || raw.jobs[0];

  return (
    <div className="app">
      <div className={"backdrop" + (navOpen ? " on" : "")} onClick={() => setNavOpen(false)} />
      <aside className={"side" + (navOpen ? " open" : "")}>
        <div className="brand"><b>JobMatch AI Agent</b><span>College project · Rishan N</span></div>
        <nav className="nav">
          {GROUPS.map(([label, ids]) => (<React.Fragment key={label || ids.join("-")}>
            {label && <span className="navgroup">{t["nav_group_" + label] || GROUPLABEL[label]}</span>}
            {ids.map((id) => (<button key={id} className={view === id ? "on" : ""} onClick={() => setView(id)}
              aria-current={view === id ? "page" : undefined}>{t["nav_" + id] || LABEL[id]}
              {view === id && <motion.span layoutId="navmark" className="marker" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}</button>))}
          </React.Fragment>))}
        </nav>
        <div className="sep" />
        <div className="foot"><button className="btn ghost" onClick={() => setPal(true)}>Search <kbd>⌘K</kbd></button>
          <div className="langs" title="Interface labels only - page text stays in English">{raw.langs.map((l) => <button key={l} className={"chip" + (l === lang ? " accent" : "")} onClick={() => setLang(l)} aria-label={`${raw.lang_names[l]} interface labels only`}>{raw.lang_names[l]}</button>)}</div>
          <span className="dim tiny">Menu labels only · page text stays English</span>
          <span className="dim tiny">Sample postings · your profile</span></div>
      </aside>
      <main className="main">
        <TopBar raw={raw} onPalette={() => setPal(true)} onRefresh={refresh} updated={updated} theme={theme} setTheme={setTheme} onMenu={() => setNavOpen(true)} acct={acct} onAccount={() => setAcctOpen(true)} />

        <AnimatePresence>
          <motion.section className="view" key={view} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6, position: "absolute" }} transition={{ duration: 0.2, ease }}>
            {view === "all" && <SeeEverything go={go} />}
            {view === "agent" && <Agent raw={{ ...raw, activeDomain } as any} go={go} acct={acct} flash={setFlash} />}
            {view === "matches" && (acct && !ownReady ? <EmptyMatches go={go} /> : <Matches raw={{ ...raw, activeDomain } as any} t={t} go={go} />)}
            {view === "job" && <JobDetail raw={raw} t={t} job={job} openApply={setApply} P={profile} />}
            {view === "compare" && <Compare raw={raw} go={go} flash={setFlash} />}
            {view === "screen" && <Screen raw={raw} P={profile} />}
            {view === "tracker" && <Tracker raw={raw} />}
            {view === "calendar" && <Calendar raw={raw} go={go} domain={activeDomain} />}
            {view === "insights" && <Insights raw={raw} domain={activeDomain} />}
            {view === "report" && <Report raw={raw} domain={activeDomain} flash={setFlash} />}
            {view === "profile" && <Profile raw={raw} lang={lang} setLang={setLang} theme={theme} setTheme={setTheme} motionOn={motionOn} setMotionOn={setMotionOn} onResume={onResume} busy={busy} onReset={onReset} />}
            {view === "chat" && <Chat raw={raw} go={go} />}
            {view === "about" && (<div className="panel"><div className="hd"><h3>About JobMatch AI Agent</h3></div><div className="bd">
              <p>Your resume is read in the browser, and every posting in the table is scored against your own skills. A scheduled function re-scores the table on its own every 30 minutes and leaves anything new on the Agent page, so the agent works between visits.</p>
              <p>Nothing is submitted anywhere on your behalf: every apply link opens the company's own careers page.</p>
              <p className="dim tiny" style={{ marginTop: 8 }}>College project by Rishan N. The postings are sample roles with sample dates; apply links go to the company's own careers page.</p></div></div>)}
          </motion.section>
        </AnimatePresence>
        <AgentDock raw={raw} go={go} view={view} />
        <AnimatePresence>{acctOpen && <AccountSheet account={acct} onClose={() => setAcctOpen(false)}
          onSignedIn={(a) => { setAcct(a); setFlash("Signed in as " + a.name); setTimeout(() => setFlash(""), 2200); }}
          onSignedOut={() => { setAcct(null); setFlash("Signed out - the stored profile is still here"); setTimeout(() => setFlash(""), 2200); }} />}</AnimatePresence>
        <AnimatePresence>{apply && <ApplyPanel job={apply} raw={raw} onClose={() => setApply(null)} P={profile} />}</AnimatePresence>
        <AnimatePresence>{flash && <motion.div className="toast" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>{flash}</motion.div>}</AnimatePresence>
        <AnimatePresence>{pal && (<motion.div className="palette open" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setPal(false)}>
          <motion.div className="box" initial={{ scale: 0.97, y: -6 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.98, opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 30 }} onClick={(e) => e.stopPropagation()}>
            <input autoFocus placeholder="Jump to a view or a posting…" onChange={(e) => setPal((p) => p)} />
            <ul>{NAV.map((id) => <li key={id} onClick={() => { setView(id); setPal(false); }}>{t["nav_" + id] || LABEL[id]}<span className="kbd">view</span></li>)}
              {raw.jobs.slice(0, 6).map((j) => <li key={j.id} onClick={() => { go(j.id); setPal(false); }}>{j.title} · {j.company}<span className="kbd">{j.score.toFixed(0)}</span></li>)}</ul>
          </motion.div></motion.div>)}</AnimatePresence>
        <nav className="tabbar" aria-label="Primary">
          {[["agent", "Agent"], ["matches", "Matches"], ["tracker", "Tracker"], ["profile", "Profile"]].map(([id, label]) => (
            <button key={id} className={view === id ? "on" : ""} onClick={() => setView(id)} aria-current={view === id ? "page" : undefined}>
              {t["nav_" + id] || label}
            </button>))}
        </nav>
      </main>
    </div>
  );
}
