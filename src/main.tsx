// @ts-nocheck
import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
import jobsRaw from "./data/jobs.json";
import places from "./data/places.json";
import demo from "./data/demo_profile.json";
import i18n from "./data/i18n.json";
import { rankJobs, meta as metaOf } from "./lib/score";
import { atsScore, tailored } from "./lib/ats";

/* Everything the app needs is bundled: no network, no Python at runtime. */
const profile = demo.profile;
const prefs = demo.prefs;
const ranked = rankJobs(jobsRaw, profile, prefs, places).map((j) => ({
  id: j.id, title: j.title, state: (String(j.location || "").split(",").pop() || "Tamil Nadu").trim(), company: j.company, city: j.city, location: j.location,
  type: j.type, work_mode: j.work_mode, pay_text: j.pay_text, pay_monthly: j.pay_monthly,
  deadline: j.deadline, days_left: j.days_left, posted: j.posted,
  apply_url: j.apply_url, url_label: j.url_label,
  apply_note: `Company careers page, checked 21 Dec 2026. Confirm the exact listing there.`,
  apply_verified: String(j.apply_url || "").startsWith("https://"),
  description: j.description, required: j.required_skills, nice: j.nice_to_have,
  score: j.match.score, breakdown: j.match.parts, verdict: j.match.verdict,
  have: j.match.matched_skills,
  missing: [...j.match.missing_required, ...j.match.missing_nice],
  distance_km: j.match.distance_km, distance_label: j.match.distance_label,
  __raw: jobsRaw.find((r) => r.id === j.id),
  ats: atsScore(j, profile),
  tailored: tailored(j, profile, j.match.score),
}));

const data = {
  user: { name: profile.name, email: profile.email, roll: "2117240040122" },
  profile, prefs,
  completeness: 100, places,
  jobs: ranked,
  meta: { ...metaOf(ranked.map((j) => j.score)), dataset: "Demo dataset: roles and dates are samples." },
  tracker: [],
  i18n, langs: ["en", "ta", "ml", "te", "hi"],
  lang_names: { en: "English", ta: "தமிழ்", ml: "മലയാളം", te: "తెలుగు", hi: "हिन्दी" },
  lang: "en", theme: "dark", locale: "en-IN",
  updated_at: new Date().toISOString(),
  credit: "Built by Rishan N — Roll No 2117240040122",
  form: {
    name: profile.name, register_number: "2117240040122",
    college: profile.education?.[0]?.institute || "Rajalakshmi Institute of Technology",
    branch: profile.branch || "ECE", year: "3", cgpa: String(profile.cgpa || "7.71"),
    phone: profile.phone, email: profile.email,
    college_email: "rishan.240122@ece.ritchennai.edu.in",
    links: Object.values(profile.links || {}),
  },
};
createRoot(document.getElementById("root")!).render(<App raw={data} />);
