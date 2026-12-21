export type Gap = { skill: string; required: number; nice: number; total: number };

type Res = { label: string; url: string };
type Step = { task: string; hours: number; res: Res };

const HARDWARE = "NPTEL course notes and a lab-bench walkthrough";
const RES: Record<string, Res> = {
  sql: { label: "freeCodeCamp relational databases track", url: "https://www.freecodecamp.org/learn" },
  pandas: { label: "10 minutes to pandas (official)", url: "https://pandas.pydata.org/docs/user_guide/10min.html" },
  java: { label: "dev.java tutorials (official)", url: "https://dev.java/learn/" },
  react: { label: "react.dev Learn (official)", url: "https://react.dev/learn" },
  "rest api": { label: "MDN HTTP guide", url: "https://developer.mozilla.org/en-US/docs/Web/HTTP" },
  "data structures": { label: "freeCodeCamp coding interview prep", url: "https://www.freecodecamp.org/learn" },
  networking: { label: "freeCodeCamp networking basics", url: "https://www.freecodecamp.org/learn" },
  "machine learning": { label: "Google ML crash course", url: "https://developers.google.com/machine-learning/crash-course" },
  docker: { label: "Docker get-started guide", url: "https://docs.docker.com/get-started/" },
  aws: { label: "AWS documentation home", url: "https://docs.aws.amazon.com/" },
  "scikit-learn": { label: "scikit-learn getting started (official)", url: "https://scikit-learn.org/stable/getting_started.html" },
  "power bi": { label: "Power BI documentation (Microsoft Learn)", url: "https://learn.microsoft.com/en-us/power-bi/" },
  "c++": { label: "LearnCpp free tutorials", url: "https://www.learncpp.com/" },
  nptel: { label: "NPTEL (free Indian engineering courses)", url: "https://nptel.ac.in/" },
};

const TASK: Record<string, string> = {
  sql: "Write five queries against one table of your own data: filter, group, join, subquery, window function. Then explain each one out loud.",
  pandas: "Load a CSV, clean the nulls, group by one column and plot it. Twenty lines of code, run end to end.",
  java: "Rebuild one small class you already wrote in Python as Java: a class, an interface, a collection and an exception.",
  react: "Build a two-page app with a form, a list that filters as you type, and state that survives a reload.",
  "rest api": "Write a small endpoint that lists and creates one resource, then call it from a page with fetch and handle the error case.",
  "data structures": "Implement a hash map and a queue from scratch, then solve five array and string problems using them.",
  networking: "Trace one HTTP request from browser to server: DNS, TCP handshake, request, response. Draw it on paper.",
  "machine learning": "Train a classifier on a small dataset, then report precision and recall and say why accuracy alone misleads.",
  "scikit-learn": "Fit three models on one dataset, then compare them on the same train/test split and say which you would ship.",
  "power bi": "Load one CSV, build a two-page report with one filter and one measure you wrote yourself, then export it.",
  docker: "Containerise one of your projects, pass a config in through an environment variable, and run it on another machine.",
  aws: "Deploy one static page and one small API to a free tier service, then delete it and check nothing is left billing.",
};

export function skillGaps(jobs: { required_skills?: string[]; nice_to_have?: string[]; required?: string[]; nice?: string[] }[], have: string[]): Gap[] {
  const known = new Set(have.map((s) => s.toLowerCase()));
  const m = new Map<string, Gap>();
  const bump = (raw: string, kind: "required" | "nice") => {
    const key = raw.trim();
    if (!key || known.has(key.toLowerCase())) return;
    const cur = m.get(key.toLowerCase()) || { skill: key, required: 0, nice: 0, total: 0 };
    cur[kind] += 1; cur.total += 1; m.set(key.toLowerCase(), cur);
  };
  jobs.forEach((j) => { (j.required_skills || j.required || []).forEach((s) => bump(s, "required")); (j.nice_to_have || j.nice || []).forEach((s) => bump(s, "nice")); });
  return [...m.values()].sort((a, b) => b.required - a.required || b.total - a.total || a.skill.localeCompare(b.skill));
}

export function step(skill: string): Step {
  const k = skill.toLowerCase();
  const res = RES[k] || RES.nptel;
  const task = TASK[k] || `Spend two sessions on ${skill}: one tutorial, then one small thing you build with it and can show in an interview.`;
  const hours = TASK[k] ? 6 : 4;
  return { task, hours, res };
}

export function weeks(gaps: Gap[], count = 4) {
  const pick = gaps.slice(0, count);
  return pick.map((g, i) => ({ week: i + 1, gap: g, ...step(g.skill) }));
}

export const HARDWARE_NOTE = HARDWARE;
