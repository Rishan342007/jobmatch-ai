import { rankJobs, meta } from "./score";

export function simulate(rawJobs: any[], profile: any, prefs: any, places: any, added: string[]) {
  const next = added.length
    ? { ...profile, skills: [...(profile.skills || []), ...added.filter((s) => !(profile.skills || []).some((x: string) => x.toLowerCase() === s.toLowerCase()))] }
    : profile;
  const ranked = rankJobs(rawJobs, next, prefs, places).map((j: any) => ({ id: j.id, title: j.title, company: j.company, score: j.match.score }));
  return { ranked, meta: meta(ranked.map((r: any) => r.score)) };
}
