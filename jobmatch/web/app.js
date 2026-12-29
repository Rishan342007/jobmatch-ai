/* JobMatch SPA — vanilla JS, no build step, no network. */
(() => {
"use strict";
const P = window.JOBMATCH;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (n) => Number(n).toLocaleString(P.locale || "en-IN");
const store = {
  get(k, d) { try { const v = localStorage.getItem("jm:" + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("jm:" + k, JSON.stringify(v)); } catch {} },
};
const T = (key, fallback) => {
  const dict = P.i18n[state.lang] || P.i18n.en;
  return dict[key] || P.i18n.en[key] || fallback || key;
};
const state = {
  view: "matches", jobId: null, cmp: [null, null],
  lang: store.get("lang", P.lang || "en"), theme: store.get("theme", P.theme || "dark"),
  motion: store.get("motion", true),
  q: "", pay: 0, dist: 600, type: "", city: "", sort: "score",
  tracker: store.get("tracker", P.tracker || []),
  notes: {}, chat: [], paletteOpen: false, palIdx: 0, notifOpen: false,
};
const band = (s) => (s >= 80 ? "good" : s >= 65 ? "warn" : "bad");
const days = (j) => (j.days_left == null ? 999 : j.days_left);
const filtered = () => {
  const q = state.q.trim().toLowerCase();
  let rows = P.jobs.filter((j) =>
    (!q || (j.title + " " + j.company + " " + j.city + " " + (j.have || []).join(" ")).toLowerCase().includes(q)) &&
    (!state.type || j.type === state.type) &&
    (!state.city || j.city === state.city) &&
    (j.pay_monthly || 0) >= state.pay * 1000 &&
    (j.distance_km == null || j.distance_km <= state.dist));
  const by = { score: (a, b) => b.score - a.score, pay: (a, b) => (b.pay_monthly || 0) - (a.pay_monthly || 0),
    days: (a, b) => days(a) - days(b), company: (a, b) => a.company.localeCompare(b.company) };
  return rows.sort(by[state.sort] || by.score);
};
const job = (id) => P.jobs.find((j) => j.id === id) || P.jobs[0];
const icon = (name, size = 16) => {
  const d = {
    matches: "M3 5h14M3 10h14M3 15h9", job: "M4 4h12v12H4zM7 8h6M7 11h4",
    compare: "M4 4h5v12H4zM11 4h5v12h-5z", chat: "M3 4h14v9H8l-4 3z",
    tracker: "M3 4h14v12H3zM6 8h8M6 12h5", report: "M5 3h7l3 3v11H5zM8 10h6M8 13h4",
    profile: "M8 8a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM3 16c0-2.5 2.2-4 5-4s5 1.5 5 4",
    about: "M10 3a7 7 0 100 14 7 7 0 000-14zM10 9v4M10 6.5v.5",
    bell: "M6 13V8a4 4 0 118 0v5l1.5 2h-11z", search: "M9 15a6 6 0 100-12 6 6 0 000 12zM13.5 13.5L17 17",
    sun: "M10 6.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM10 2v1.5M10 16.5V18M2 10h1.5M16.5 10H18",
    moon: "M13 3a7 7 0 100 14 6 6 0 010-14z", check: "M4 10l4 4 8-8", x: "M5 5l10 10M15 5L5 15",
  }[name];
  return `<svg width="${size}" height="${size}" viewBox="0 0 20 20" fill="none" stroke="currentColor"
    stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d || ""}"/></svg>`;
};
const NAV = [["matches", "nav_matches", "Matches"], ["job", "nav_job", "Job detail"],
  ["compare", "nav_compare", "Compare"], ["chat", "nav_chat", "Chat"], ["tracker", "nav_tracker", "Tracker"],
  ["report", "nav_report", "Report"], ["profile", "nav_profile", "Profile"], ["about", "nav_about", "About"]];
const view = () => $("#view");
const mount = (html, cls = "enter") => {
  const v = view();
  v.classList.remove("enter", "leave");
  v.innerHTML = html;
  void v.offsetWidth;
  v.classList.add(cls);
  v.scrollTop = 0;
  reveal();
};
const reveal = () => {
  $$(".stagger", view()).forEach((box) => {
    [...box.children].forEach((el, i) => { el.style.animationDelay = Math.min(i * 34, 340) + "ms"; });
  });
  $$(".tbl tbody tr", view()).forEach((tr, i) => { tr.style.animationDelay = Math.min(i * 18, 320) + "ms"; });
  $$("[data-count]", view()).forEach(countUp);
};
const countUp = (el) => {
  const to = Number(el.dataset.count);
  const dec = (el.dataset.dec | 0);
  if (!state.motion || !isFinite(to)) { el.textContent = el.dataset.fmt || fmt(to); return; }
  const t0 = performance.now(), dur = 620;
  const tick = (t) => {
    const p = Math.min(1, (t - t0) / dur);
    const e = 1 - Math.pow(1 - p, 3);
    const v = to * e;
    el.textContent = dec ? v.toFixed(dec) : fmt(Math.round(v));
    if (p < 1) requestAnimationFrame(tick);
    else el.textContent = el.dataset.fmt || (dec ? to.toFixed(dec) : fmt(to));
  };
  requestAnimationFrame(tick);
};
