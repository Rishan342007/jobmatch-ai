// @ts-nocheck
import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
import jobsRaw from "./data/jobs.json";
import places from "./data/places.json";
import demo from "./data/demo_profile.json";
import i18n from "./data/i18n.json";
import { meta as metaOf } from "./lib/score";
import { mapRanked } from "./lib/rank";

/* Everything the app needs is bundled: no network, no Python at runtime. */
const profile = demo.profile;
const prefs = demo.prefs;
const ranked = mapRanked(jobsRaw, profile, prefs, places);

const data = {
  user: { name: profile.name, email: profile.email, roll: "demo" },
  profile, prefs,
  completeness: 100, places,
  jobs: ranked,
  meta: { ...metaOf(ranked.map((j) => j.score)), dataset: "Demo dataset: roles and dates are samples." },
  tracker: [],
  i18n, langs: ["en", "ta", "ml", "te", "hi"],
  lang_names: { en: "English", ta: "தமிழ்", ml: "മലയാളം", te: "తెలుగు", hi: "हिन्दी" },
  lang: "en", theme: "dark", locale: "en-IN",
  updated_at: new Date().toISOString(),
  credit: "College project demo",
  form: {
    name: profile.name, register_number: "0000000000000",
    college: profile.education?.[0]?.institute || "Demo Institute of Technology",
    branch: profile.branch || "ECE", year: "3", cgpa: String(profile.cgpa || "7.71"),
    phone: profile.phone, email: profile.email,
    college_email: "student@example.edu",
    links: Object.values(profile.links || {}),
  },
};
createRoot(document.getElementById("root")!).render(<App raw={data} />);
