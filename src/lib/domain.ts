import DOMAINS from "../data/domains.json";

export type Domain = { id: string; label: string; match: string[] };
export const domains: Domain[] = DOMAINS as Domain[];
export const domainById = (id: string) => domains.find((d) => d.id === id) || domains[0];

/** Which domain a posting belongs to, from its own text. First domain whose keywords hit the title wins. */
export function jobDomain(job: any): string {
  const text = `${job.title || ""} ${(job.required_skills || job.required || []).join(" ")}`.toLowerCase();
  for (const d of domains) {
    if (d.match.some((k) => text.includes(k))) return d.id;
  }
  return "it";
}

export function filterByDomain(jobs: any[], domainId: string): any[] {
  return jobs.filter((j) => (j.domain || jobDomain(j)) === domainId);
}

/** A profile is usable for scoring only when it carries skills; otherwise the app shows the empty state. */
export function profileReady(profile: any): boolean {
  return !!(profile && Array.isArray(profile.skills) && profile.skills.length >= 3);
}
