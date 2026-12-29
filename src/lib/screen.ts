/** Screen any pasted job description with the same matcher used on the 42 postings. */
import { scoreJob, type Job, type Profile, type Prefs } from "./score";

const EXTRA = ["Python", "SQL", "C", "C++", "Java", "Excel", "MATLAB", "Linux", "Git", "AutoCAD",
  "Verilog", "VHDL", "Embedded C", "RTOS", "SPI", "I2C", "UART", "PCB", "Altium", "KiCad"];

export function vocabulary(profile: Profile, jobs: Job[]): string[] {
  const set = new Set<string>(EXTRA);
  (profile.skills || []).forEach((s: string) => set.add(s));
  jobs.forEach((j) => {
    (j.required_skills || []).forEach((s: string) => set.add(s));
    (j.nice_to_have || []).forEach((s: string) => set.add(s));
  });
  return [...set].sort((a, b) => b.length - a.length);
}

const norm = (t: string) => " " + t.toLowerCase().replace(/[^a-z0-9+#. ]+/g, " ").replace(/\s+/g, " ") + " ";

export function detectSkills(text: string, vocab: string[]): string[] {
  const low = norm(text);
  const found: string[] = [];
  for (const s of vocab) {
    const n = s.toLowerCase();
    if (n.length < 3) {
      if (low.includes(" " + n + " ")) found.push(s);
      continue;
    }
    if (low.includes(" " + n + " ") || low.includes(" " + n + "s ")) found.push(s);
  }
  return [...new Set(found)];
}

export function screenJD(text: string, profile: Profile, prefs: Prefs,
  places: Record<string, [number, number]>, jobs: Job[]) {
  const vocab = vocabulary(profile, jobs);
  const detected = detectSkills(text, vocab);
  const lower = text.toLowerCase();

  const yrs = /(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)/i.exec(text);
  const lpa = /(\d+(?:\.\d+)?)\s*(?:-|to)?\s*(\d+(?:\.\d+)?)?\s*lpa/i.exec(text);
  const monthly = /(?:₹|rs\.?|inr)\s*([\d,]+)\s*(?:\/|per\s*)?\s*month/i.exec(text);
  const city = Object.keys(places).find((c) => new RegExp("\\b" + c.toLowerCase() + "\\b").test(lower));
  const remote = /\bremote\b|work from home|work-from-home/.test(lower);
  const level = /\bph\.?\s?d\b/.test(lower) ? "PhD"
    : /\bm\.?\s?tech\b|\bm\.?\s?e\b|\bmaster/.test(lower) ? "PG"
      : /diploma/.test(lower) ? "Diploma" : "UG";

  let pay_monthly = 0;
  let pay_text = "not stated in the description";
  if (monthly) {
    pay_monthly = Number(monthly[1].replace(/,/g, ""));
    pay_text = `₹${pay_monthly.toLocaleString("en-IN")}/month (from the description)`;
  } else if (lpa) {
    const hi = Number(lpa[2] || lpa[1]);
    pay_monthly = Math.round((hi * 100000) / 12);
    pay_text = `₹${hi} LPA (from the description)`;
  }

  const firstLine = text.trim().split(/\r?\n/).map((l) => l.trim()).find((l) => l.length > 3) || "Pasted job description";
  const job: Job = {
    id: "pasted", title: firstLine.slice(0, 90), company: "Pasted description",
    city: city || prefs.home || "Chengalpattu", work_mode: remote ? "Remote" : "On-site",
    required_skills: detected, nice_to_have: [], education_level: level, branches: [],
    experience_years: yrs ? Number(yrs[1]) : 0, pay_monthly, pay_text,
  };
  return { job, match: scoreJob(job, profile, prefs, places), detected };
}

export const SAMPLE_JD = `Embedded Firmware Intern - Chennai
Sanmina, Chennai (on-site, 6 months)

We are looking for an embedded firmware intern to work on board bring-up for
power electronics products. You will write C on ARM Cortex-M, debug with
oscilloscope and logic analyser, and test I2C, SPI and UART peripherals.

Requirements
- B.E / B.Tech in ECE, EEE or Instrumentation
- Strong C programming, Embedded C on microcontrollers
- I2C, SPI, UART, RTOS basics
- Python for test automation is a plus
- 0-1 years experience, freshers welcome

Stipend: ₹18,000/month. Location: Chennai.`;
