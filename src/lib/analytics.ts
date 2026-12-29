export type Job = { score: number; city?: string; type?: string; pay_monthly?: number | null; deadline?: string; required?: string[]; nice?: string[]; required_skills?: string[]; nice_to_have?: string[]; company?: string; title?: string };

export function histogram(jobs: Job[]) {
  // The buckets must cover every posting, or the bars stop adding up to the table.
  // Bounds are half-open: a score of 79.2 belongs to 70-79, not to a gap between
  // 79 and 80. Closed integer bounds silently dropped every posting with a decimal
  // that crossed a boundary, which is how the bars stopped adding up to the table.
  const buckets = [[0, 50, "0-49"], [50, 60, "50-59"], [60, 70, "60-69"], [70, 80, "70-79"], [80, 90, "80-89"], [90, 100.01, "90-100"]] as const;
  return buckets.map(([lo, hi, label]) => ({ label, lo, hi,
    n: jobs.filter((j) => { const s = Number.isFinite(j.score) ? j.score : 0; return s >= lo && s < hi; }).length }));
}

export function skillDemand(jobs: Job[], have: string[], top = 10) {
  const mine = new Set(have.map((s) => s.toLowerCase()));
  const m = new Map<string, { skill: string; n: number; have: boolean }>();
  jobs.forEach((j) => {
    const seen = new Set<string>();
    (j.required || j.required_skills || []).forEach((s) => {
      const k = s.trim(); const low = k.toLowerCase();
      if (!k || seen.has(low)) return; seen.add(low);
      const cur = m.get(low) || { skill: k, n: 0, have: mine.has(low) };
      cur.n += 1; m.set(low, cur);
    });
  });
  return [...m.values()].sort((a, b) => b.n - a.n || a.skill.localeCompare(b.skill)).slice(0, top);
}

export function byCity(jobs: Job[]) {
  const m = new Map<string, { city: string; n: number; sum: number; best: number }>();
  jobs.forEach((j) => {
    const k = j.city || "—";
    const cur = m.get(k) || { city: k, n: 0, sum: 0, best: 0 };
    cur.n += 1; cur.sum += j.score; cur.best = Math.max(cur.best, j.score); m.set(k, cur);
  });
  return [...m.values()].map((c) => ({ ...c, avg: c.sum / c.n })).sort((a, b) => b.n - a.n || b.avg - a.avg);
}

export function payByType(jobs: Job[]) {
  const m = new Map<string, { type: string; n: number; sum: number; max: number }>();
  jobs.forEach((j) => {
    if (!j.pay_monthly) return;
    const k = j.type || "—";
    const cur = m.get(k) || { type: k, n: 0, sum: 0, max: 0 };
    cur.n += 1; cur.sum += j.pay_monthly; cur.max = Math.max(cur.max, j.pay_monthly); m.set(k, cur);
  });
  return [...m.values()].map((t) => ({ ...t, avg: Math.round(t.sum / t.n) })).sort((a, b) => b.avg - a.avg);
}

export function deadlineWeeks(jobs: Job[]) {
  const m = new Map<string, number>();
  jobs.forEach((j) => {
    if (!j.deadline) return;
    const d = new Date(j.deadline + "T00:00:00");
    if (isNaN(d.getTime())) return;
    const day = d.getDay() === 0 ? 7 : d.getDay();
    const monday = new Date(d); monday.setDate(d.getDate() - (day - 1));
    const key = monday.toISOString().slice(0, 10);
    m.set(key, (m.get(key) || 0) + 1);
  });
  return [...m.entries()].sort().map(([k, n]) => ({ week: k, n }));
}
