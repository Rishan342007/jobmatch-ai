// @ts-nocheck
import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
import jobsRaw from "./data/jobs.json";
import places from "./data/places.json";
import owner from "./data/owner_profile.json";
import i18n from "./data/i18n.json";
import { meta as metaOf } from "./lib/score";
import { mapRanked } from "./lib/rank";

/* Everything the app needs is bundled: no network, no Python at runtime. */
const profile = owner.profile;
const prefs = owner.prefs;
const ranked = mapRanked(jobsRaw, profile, prefs, places);

const data = {
  user: { name: profile.name, email: profile.email, roll: profile.register_number },
  profile, prefs,
  completeness: 100, places,
  jobs: ranked,
  meta: { ...metaOf(ranked.map((j) => j.score)), dataset: "Sample postings: roles and dates are samples. Your profile is real." },
  tracker: [],
  i18n, langs: ["en", "ta", "ml", "te", "hi"],
  lang_names: { en: "English", ta: "தமிழ்", ml: "മലയാളം", te: "తెలుగు", hi: "हिन्दी" },
  lang: "en", theme: "dark", locale: "en-IN",
  updated_at: new Date().toISOString(),
  credit: "Rishan N - 2117240040122",
  form: {
    name: profile.name, register_number: profile.register_number,
    college: profile.college,
    branch: profile.branch || "ECE", year: profile.year || "3", cgpa: String(profile.cgpa || ""),
    phone: profile.phone, email: profile.email,
    college_email: "",
    links: Object.values(profile.links || {}),
  },
};
createRoot(document.getElementById("root")!).render(<App raw={data} />);
