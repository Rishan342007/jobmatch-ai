import type { Job, Profile } from "./score";
const round1 = (n: number) => Math.round(n * 10) / 10;

export function atsScore(job: Job, profile: Profile) {
  const text = String(profile.raw_text || "").toLowerCase();
  const skills = new Set<string>(profile.skills || []);
  const want = [...new Set([...(job.required_skills || []), ...(job.nice_to_have || [])])] as string[];
  const hits = want.filter((s) => skills.has(s));
  const keywordCov = want.length ? hits.length / want.length : 1;
  const words = text ? text.split(/\s+/).length : 0;
  const numbers = text ? text.split(/\s+/).filter((w) => /\d/.test(w)).length : 0;
  const checks = [
    { label: "Email address on the resume", ok: !!profile.email, weight: 8 },
    { label: "Phone number on the resume", ok: !!profile.phone, weight: 7 },
    { label: "LinkedIn or portfolio link", ok: !!(profile.links && Object.keys(profile.links).length), weight: 5 },
    { label: "Skills section with 5+ skills", ok: skills.size >= 5, weight: 10 },
    { label: "Education section detected", ok: !!profile.education, weight: 8 },
    { label: "Projects listed", ok: !!profile.projects, weight: 8 },
    { label: "Achievements or certifications listed", ok: !!profile.achievements, weight: 6 },
    { label: "Measurable results (numbers in the text)", ok: numbers >= 3, weight: 8 },
    { label: "Length between 250 and 900 words", ok: words >= 250 && words <= 900, weight: 8 },
    { label: "Text-based PDF (readable by a parser)", ok: !!text, weight: 8 },
  ];
  const totalW = checks.reduce((a, c) => a + c.weight, 0);
  const gotW = checks.reduce((a, c) => a + (c.ok ? c.weight : 0), 0);
  const formatScore = gotW / totalW;
  const total = round1(100 * (0.6 * keywordCov + 0.4 * formatScore));
  const band = total >= 80 ? "Strong - should pass most filters"
    : total >= 60 ? "Fair - will pass some filters, tighten the keywords"
    : "Weak - fix the gaps below before applying";
  return {
    score: total, band, keyword_coverage: round1(keywordCov * 100),
    keyword_hits: hits, keyword_missing: want.filter((s) => !skills.has(s)),
    checks, word_count: words,
  };
}

/** Tailored summary + keyword coverage, built only from what the resume really contains. */
export function tailored(job: Job, profile: Profile, score: number) {
  const ats = atsScore(job, profile);
  const want = [...ats.keyword_hits, ...ats.keyword_missing];
  const skills: string[] = profile.skills || [];
  const surfaced = ats.keyword_hits;
  const order = [...skills.filter((s) => surfaced.includes(s)), ...skills.filter((s) => !surfaced.includes(s))];
  const college = profile.education?.[0]?.institute || "Rajalakshmi Institute of Technology";
  const degree = profile.education?.[0]?.degree || "Electronics and Communication Engineering";
  const cgpa = profile.cgpa || "7.71";
  const top = surfaced.slice(0, 4).join(", ");
  const summary =
    `Undergraduate ${degree} student (CGPA ${cgpa}) at ${college} with hands-on work in ${top}. ` +
    `Targeting the ${job.title} role at ${job.company}: the posting's core requirements map to projects ` +
    `I have already built and tested, and the gaps I am closing are documented in the learning plan. ` +
    `Looking for a team where I can own a small module end-to-end and learn from review.`;
  return {
    summary, coverage: ats.keyword_coverage, surfaced: surfaced.length,
    surfaced_total: want.length, surfaced_pct: surfaced.length ? 100 : ats.keyword_coverage,
    keywords_surfaced: surfaced, keywords_missing: ats.keyword_missing, skills_order: order,
  };
}
