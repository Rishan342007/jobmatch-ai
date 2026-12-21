/** One place that turns raw postings + a profile into the app's job rows, so any profile can be scored. */
import { rankJobs, meta as metaOf } from "./score";
import { atsScore, tailored } from "./ats";

export function mapRanked(jobsRaw: any[], profile: any, prefs: any, places: any) {
  return rankJobs(jobsRaw, profile, prefs, places).map((j: any) => ({
    id: j.id, domain: (j as any).domain || "ece", title: j.title, state: (String(j.location || "").split(",").pop() || "Tamil Nadu").trim(), company: j.company, city: j.city, location: j.location,
    type: j.type, work_mode: j.work_mode, pay_text: j.pay_text, pay_monthly: j.pay_monthly,
    deadline: j.deadline, days_left: j.days_left, posted: j.posted,
    apply_url: j.apply_url, url_label: j.url_label,
    apply_note: "Company careers page, checked 21 Dec 2026. Confirm the exact listing there.",
    apply_verified: String(j.apply_url || "").startsWith("https://"),
    description: j.description, required: j.required_skills, nice: j.nice_to_have,
    score: j.match.score, breakdown: j.match.parts, verdict: j.match.verdict,
    have: j.match.matched_skills,
    // Required gaps and nice-to-have gaps stay separate: mixing them made Compare and the
    // brief disagree about whether anything was missing.
    missing: j.match.missing_required,
    missing_nice: j.match.missing_nice,
    distance_km: j.match.distance_km, distance_label: j.match.distance_label,
    __raw: jobsRaw.find((r: any) => r.id === j.id),
    ats: atsScore(j, profile),
    tailored: tailored(j, profile, j.match.score),
  }));
}

export function metaFor(jobs: any[]) { return metaOf(jobs.map((j: any) => j.score)); }

/** A profile is only worth scoring when it carries at least a few skills of the user's own. */
export function profileHasResume(p: any): boolean {
  return !!(p && Array.isArray(p.skills) && p.skills.length >= 3);
}
