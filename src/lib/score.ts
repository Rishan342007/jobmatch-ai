/** Client-side port of jobmatch/matcher.py. Deterministic, no network. */
export type Job = Record<string, any>;
export type Profile = Record<string, any>;
export type Prefs = Record<string, any>;

export const WEIGHTS = { skills: 45, education: 15, location: 15, salary: 10, experience: 15 };
const LEVEL_RANK: Record<string, number> = { "10th": 1, "12th": 2, Diploma: 3, UG: 4, PG: 5, PhD: 6 };
const SOFT = new Set(["Communication", "Teamwork", "Problem Solving", "Documentation", "Agile", "Excel"]);
const w = (s: string) => (SOFT.has(s) ? 0.5 : 1);

const round1 = (n: number) => Math.round(n * 10) / 10;
const overlap = (have: Set<string>, want: string[]) => [
  want.filter((s) => have.has(s)),
  want.filter((s) => !have.has(s)),
] as [string[], string[]];

function weightedCov(have: Set<string>, want: string[]): number {
  const total = want.reduce((a, s) => a + w(s), 0);
  if (!total) return 0;
  return want.reduce((a, s) => a + (have.has(s) ? w(s) : 0), 0) / total;
}

export function skillComponent(have: Set<string>, job: Job): [number, string[], string[], string[]] {
  const req: string[] = job.required_skills || [];
  const nice: string[] = job.nice_to_have || [];
  const [matchedReq, missingReq] = overlap(have, req);
  const [matchedNice, missingNice] = overlap(have, nice);
  const reqCov = req.length ? weightedCov(have, req) : 1;
  const niceCov = nice.length ? weightedCov(have, nice) : 0;
  let score = 100 * (0.75 * reqCov + 0.25 * niceCov);
  if (req.length && !matchedReq.length) score = Math.min(score, 18);
  if (req.length < 3) score *= 0.9;
  score = Math.min(score, 98) * Math.min(1, 0.88 + 0.02 * req.length);
  score = Math.min(score, 96);
  const matched = [...new Set([...matchedReq, ...matchedNice])];
  return [round1(score), matched, missingReq, missingNice];
}

function educationComponent(profile: Profile, job: Job): [number, string] {
  const need = job.education_level || "UG";
  const have = profile.level;
  if (need === "any") return [100, "No specific degree required"];
  const needRank = LEVEL_RANK[need] ?? 4;
  const haveRank = LEVEL_RANK[have] ?? 0;
  let base: number;
  let note: string;
  if (haveRank >= needRank) {
    base = 100;
    note = `${have || "your degree"} meets the ${need} requirement`;
  } else {
    base = 45;
    note = `needs ${need}; your resume shows ${have || "nothing detected"}`;
  }
  if (haveRank > needRank) {
    base = 60;
    note += ` - this role expects ${need}, you are above it`;
  }
  const branches: string[] = job.branches || [];
  if (branches.length) {
    if (branches.includes(profile.branch)) note += `, branch ${profile.branch} is on the list`;
    else {
      base = Math.min(base, 70);
      note += `, branch should be ${branches.join("/")}`;
    }
  }
  return [round1(base), note];
}

export function haversineKm(a: [number, number], b: [number, number]): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const la1 = toRad(a[0]);
  const la2 = toRad(b[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function distanceFrom(job: Job, home: string, places: Record<string, [number, number]>): number | null {
  if (job.work_mode === "Remote") return 0;
  const a = places[home];
  const b = places[job.city];
  if (!a || !b) return null;
  return round1(haversineKm(a, b));
}

export function distanceLabel(km: number | null, workMode = ""): string {
  if (workMode === "Remote") return "remote";
  if (km == null) return "distance unknown";
  if (km <= 1) return "in your city";
  return `${Math.round(km)} km away`;
}

function locationComponent(profile: Profile, job: Job, prefs: Prefs, places: Record<string, [number, number]>): [number, string] {
  const home = prefs.home || "Chengalpattu";
  if (job.work_mode === "Remote") return [90, "Remote role"];
  const km = distanceFrom(job, home, places);
  const preferred = (prefs.cities || []).map((c: string) => c.toLowerCase());
  if (preferred.length && preferred.includes(String(job.city).toLowerCase()))
    return [100, `${job.city} is one of your preferred locations`];
  if (km == null) return [55, `${job.city} (distance unknown)`];
  if (km <= 1) return [100, `same city as your home base (${home})`];
  if (km <= 15) return [100, `${Math.round(km)} km from ${home}`];
  if (km <= 35) return [88, `${Math.round(km)} km from ${home}`];
  if (km <= 80) return [68, `${Math.round(km)} km from ${home}`];
  if (km <= 300) return [40, `${Math.round(km)} km from ${home} - relocation likely`];
  return [22, `${Math.round(km)} km from ${home} - relocation needed`];
}

function salaryComponent(job: Job, prefs: Prefs): [number, string] {
  const pay = job.pay_monthly || 0;
  const want = prefs.min_pay || 0;
  const label = job.pay_text || `₹${pay.toLocaleString("en-IN")}/month`;
  if (!want) return [82, `${label} (no minimum set, so this is a neutral score)`];
  if (pay >= want) return [100, `${label} meets your ₹${want.toLocaleString("en-IN")}/month minimum`];
  return [round1(Math.max(20, 100 * (pay / want))), `${label} is below your ₹${want.toLocaleString("en-IN")}/month minimum`];
}

function experienceComponent(profile: Profile, job: Job): [number, string] {
  const need = job.experience_years || 0;
  const have = profile.years_experience || 0;
  const g = (n: number) => (Number.isInteger(n) ? String(n) : String(n));
  if (need <= have) return [100, `needs ${g(need)} ${need === 1 ? "year" : "years"}, you show about ${g(have)}`];
  return [round1(Math.max(20, 100 - 30 * (need - have))), `needs ${g(need)} ${need === 1 ? "year" : "years"}, you show about ${g(have)}`];
}

export function verdict(score: number): string {
  if (score >= 78) return "Strong match";
  if (score >= 60) return "Good match";
  if (score >= 45) return "Possible with some upskilling";
  return "Stretch match";
}

export function scoreJob(job: Job, profile: Profile, prefs: Prefs, places: Record<string, [number, number]>) {
  const have = new Set<string>(profile.skills || []);
  const [skillScore, matched, missingReq, missingNice] = skillComponent(have, job);
  const [eduScore, eduNote] = educationComponent(profile, job);
  const [locScore, locNote] = locationComponent(profile, job, prefs, places);
  const [salScore, salNote] = salaryComponent(job, prefs);
  const [expScore, expNote] = experienceComponent(profile, job);
  const listed = (job.required_skills || []).length + (job.nice_to_have || []).length;
  const parts = {
    skills: { score: skillScore, weight: WEIGHTS.skills, note: `${matched.length} of ${listed} listed skills found on the resume` },
    education: { score: eduScore, weight: WEIGHTS.education, note: eduNote },
    location: { score: locScore, weight: WEIGHTS.location, note: locNote },
    salary: { score: salScore, weight: WEIGHTS.salary, note: salNote },
    experience: { score: expScore, weight: WEIGHTS.experience, note: expNote },
  };
  const raw = Object.values(parts).reduce((a, p) => a + p.score * p.weight, 0) /
    Object.values(WEIGHTS).reduce((a, b) => a + b, 0);
  // Clamp: a component can exceed 100 when a posting lists mostly soft skills, and an
  // out-of-range score used to fall outside every histogram bucket and vanish from counts.
  const total = Math.max(0, Math.min(100, raw));
  const km = distanceFrom(job, prefs.home || "Chengalpattu", places);
  return {
    job_id: job.id, score: round1(total), parts, matched_skills: matched,
    missing_required: missingReq, missing_nice: missingNice, distance_km: km,
    distance_label: distanceLabel(km, job.work_mode || ""), verdict: verdict(total),
  };
}

export function rankJobs(jobs: Job[], profile: Profile, prefs: Prefs, places: Record<string, [number, number]>) {
  const scored = jobs.map((j) => ({ ...j, match: scoreJob(j, profile, prefs, places) })) as Array<Job & { match: ReturnType<typeof scoreJob> }>;
  scored.sort((a, b) => (b.match.score - a.match.score) || (((a.days_left as number) ?? 999) - ((b.days_left as number) ?? 999)));
  return scored;
}

export function meta(scores: number[]) {
  const desc = [...scores].sort((a, b) => b - a);
  const mid = desc.length >> 1;
  const median = desc.length % 2 ? desc[mid] : round1((desc[mid - 1] + desc[mid]) / 2);
  return {
    count: scores.length,
    strong: scores.filter((s) => s >= 75).length,
    top: round1(desc[0] ?? 0),
    low: round1(desc[desc.length - 1] ?? 0),
    median,
  };
}
