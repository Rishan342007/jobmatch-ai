/**
 * The agent's own state and its daily brief.
 *
 * The brief is computed from the dataset and the profile. It never comes from the model, so it
 * cannot invent a posting, a date or a gap, and every number in it can be checked against the table.
 */

export type Commitment = {
  jobId: string; title: string; company: string; action: string; ts: number; done?: boolean;
};
export type AgentState = {
  lastSeen: number;
  commitments: Commitment[];
  recommended: { jobId: string; title: string; ts: number }[];
};

const key = (who: string) => "jm:agent:" + (who || "local");

export function loadAgent(who: string): AgentState {
  try {
    const v = localStorage.getItem(key(who));
    if (v) {
      const s = JSON.parse(v);
      return { lastSeen: s.lastSeen || 0, commitments: s.commitments || [], recommended: s.recommended || [] };
    }
  } catch {}
  return { lastSeen: 0, commitments: [], recommended: [] };
}

export function saveAgent(who: string, s: AgentState) {
  try { localStorage.setItem(key(who), JSON.stringify(s)); } catch {}
}

export type Tone = "act" | "stretch" | "thin";

export type Brief = {
  tone: Tone;
  headline: string;
  why: string;
  soonest: { title: string; company: string; days: number; score: number } | null;
  gap: { skill: string; count: number } | null;
  action: string;
  job: any | null;
  openCount: number;
};

/** Most common missing skill across the top postings, so the advice is about the pattern, not one row. */
function topGap(jobs: any[]) {
  const counts: Record<string, number> = {};
  jobs.slice(0, 5).forEach((j) => (j.missing || []).forEach((s: string) => { counts[s] = (counts[s] || 0) + 1; }));
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return best ? { skill: best[0], count: best[1] } : null;
}

export function buildBrief(raw: any): Brief {
  const open = (raw.jobs || []).filter((j: any) => (j.days_left ?? 0) > 0);
  const sorted = [...open].sort((a: any, b: any) => b.score - a.score);
  const top = sorted[0] || null;
  const soonestJob = [...open].sort((a: any, b: any) => (a.days_left ?? 999) - (b.days_left ?? 999))[0] || null;
  const gap = topGap(sorted);
  const soonest = soonestJob
    ? { title: soonestJob.title, company: soonestJob.company, days: soonestJob.days_left, score: Math.round(soonestJob.score * 10) / 10 }
    : null;

  if (!top) {
    return { tone: "thin", headline: "There is nothing open in this domain right now.",
      why: "Every posting in the dataset has closed. Nothing here is worth acting on today.",
      soonest: null, gap: null, action: "Switch domain on the data view", job: null, openCount: 0 };
  }

  const score = Math.round(top.score * 10) / 10;
  const required = (top.required || []).length;
  const have = required - (top.missing || []).filter((s: string) => (top.required || []).includes(s)).length;
  const missingReq = (top.missing || []).filter((s: string) => (top.required || []).includes(s));

  if (score < 60) {
    return {
      tone: "thin",
      headline: "Nothing here is a strong fit yet, so I am not going to invent urgency.",
      why: `The best of ${open.length} open postings is ${top.title} at ${top.company} at ${score}, and that is not close. ${gap ? `The pattern across the top five is ${gap.skill}, missing from ${gap.count} of them.` : ""}`.trim(),
      soonest, gap, action: "Add your skills and resume on Profile", job: top, openCount: open.length,
    };
  }

  const stretch = score < 75;
  return {
    tone: stretch ? "stretch" : "act",
    headline: stretch
      ? `${top.title} at ${top.company} is a stretch, not a sure thing.`
      : `${top.title} at ${top.company} is the one to act on now.`,
    why: `${score} match, ${top.days_left} days left, ${have} of ${required} required skills.`
      + (missingReq.length ? ` The gap is ${missingReq.slice(0, 2).join(" and ")}.` : " Nothing required is missing.")
      + (soonest && soonest.title !== top.title ? ` The soonest deadline is ${soonest.title} at ${soonest.company}, ${soonest.days} days.` : ""),
    soonest, gap, action: stretch ? "Open it anyway, or close the gap first" : "Open it and draft the tailored resume",
    job: top, openCount: open.length,
  };
}
