/** Deterministic, dataset-grounded answers. No model, no network: every sentence maps to a field. */
export type Answer = { text: string; source: string };

const money = (n?: number | null) => (n ? `Rs ${n.toLocaleString("en-IN")}/month` : "pay not listed");

export function digest(raw: any) {
  const jobs = raw.jobs;
  const top = [...jobs].sort((a: any, b: any) => b.score - a.score).slice(0, 3);
  const week = jobs.filter((j: any) => (j.days_left ?? 999) <= 7).sort((a: any, b: any) => a.days_left - b.days_left);
  const strong = jobs.filter((j: any) => j.score >= 75).length;
  const soonest = [...jobs].sort((a: any, b: any) => (a.days_left ?? 999) - (b.days_left ?? 999)).slice(0, 3);
  const generated = new Date().toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return { top, week, soonest, strong, generated, total: jobs.length };
}

export function ask(text: string, raw: any): Answer {
  const q = text.toLowerCase().trim();
  const jobs = raw.jobs;
  const pick = (j: any) => `${j.title} at ${j.company}`;

  // Job-specific: "should I apply to <company or title>"
  const named = jobs.find((j: any) => {
    const c = (j.company || "").toLowerCase(), t = (j.title || "").toLowerCase();
    return (c && q.includes(c)) || (t.length > 5 && q.includes(t));
  });
  if (named && /(should i|apply|worth|good idea|chance)/.test(q)) return verdict(named);

  if (/(should i apply|worth applying|good idea)/.test(q)) {
    const best = [...jobs].sort((a, b) => b.score - a.score)[0];
    return verdict(best);
  }
  if (/(top|best|strongest)/.test(q) && /(match|job|role|posting)/.test(q)) {
    const top = [...jobs].sort((a, b) => b.score - a.score).slice(0, 3);
    const allLocal = top.every((j: any) => (j.state || "Tamil Nadu") === "Tamil Nadu");
    const maxDays = Math.max(...top.map((j: any) => j.days_left ?? 0));
    return { text: `Your three strongest matches: ${top.map((j) => `${pick(j)} at ${j.score.toFixed(1)}%`).join("; ")}. ${allLocal ? "All three are inside Tamil Nadu" : "Some of these are outside Tamil Nadu"}, and the latest deadline among them is ${maxDays} days away.`, source: "fields: title, company, score, days_left, state" };
  }
  if (/(deadline|closing|last date|this week)/.test(q)) {
    const week = jobs.filter((j: any) => (j.days_left ?? 999) <= 7).sort((a: any, b: any) => a.days_left - b.days_left);
    if (!week.length) return { text: "No posting in the dataset closes within the next 7 days.", source: "field: days_left" };
    return { text: `${week.length} postings close within 7 days: ${week.slice(0, 5).map((j: any) => `${pick(j)} (${j.days_left} days)`).join("; ")}. The full list is on the Calendar view.`, source: "field: days_left" };
  }
  if (/(gap|missing|learn|skill)/.test(q)) {
    const counts = new Map<string, number>();
    jobs.forEach((j: any) => (j.missing || []).forEach((s: string) => counts.set(s, (counts.get(s) || 0) + 1)));
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
    return { text: `Your biggest gaps by how many postings ask for them: ${top.map(([s, n]) => `${s} (${n} postings)`).join(", ")}. The Learning plan tab on any posting turns these into a four-week order.`, source: "fields: missing[], required_skills" };
  }
  if (/ats/.test(q)) {
    const best = [...jobs].sort((a, b) => b.score - a.score)[0];
    return { text: `For ${pick(best)} your resume scores ${best.ats.score}/100 on the ATS check with ${best.ats.keyword_coverage}% keyword coverage, ${best.ats.word_count} words. Open that posting's ATS check tab for the five checks behind the number.`, source: "fields: ats.score, ats.keyword_coverage, ats.word_count" };
  }
  if (/(pay|salary|stipend|money)/.test(q)) {
    const paid = jobs.filter((j: any) => j.pay_monthly).sort((a: any, b: any) => b.pay_monthly - a.pay_monthly);
    const best = paid[0];
    return { text: `Highest listed pay in the dataset is ${pick(best)} at ${money(best.pay_monthly)}. ${paid.length} of ${jobs.length} postings list pay; the rest say "not listed", and I will not estimate those.`, source: "fields: pay_monthly, pay_text" };
  }
  if (/(distance|near|commute|location|city)/.test(q)) {
    const near = jobs.filter((j: any) => (j.distance_km ?? 9999) <= 50).sort((a: any, b: any) => (a.distance_km ?? 0) - (b.distance_km ?? 0));
    return { text: `${near.length} postings are within 50 km of Chengalpattu. Nearest: ${near.slice(0, 3).map((j: any) => `${pick(j)} (${j.distance_label})`).join("; ")}.`, source: "fields: distance_km, distance_label" };
  }
  if (/(apply|how do i)/.test(q)) {
    return { text: "Open a posting, check the Apply tab: it links straight to that employer's real careers page and stops there. JobMatch prepares the resume and form answers, you submit. It never auto-applies.", source: "fields: apply_url, apply_note" };
  }
  if (/(median|average score|distribution)/.test(q)) {
    return { text: `Across ${jobs.length} postings the median match is ${raw.meta.median}%, best ${raw.meta.top}%, and ${raw.meta.strong} postings sit at 75% or above. The Analytics view has the full spread.`, source: "fields: score, meta.median, meta.strong" };
  }
  return { text: "The dataset does not cover that. I can answer from the 42 postings, your resume profile and your scores: matches, deadlines, skill gaps, ATS, pay, distance, and whether a specific posting is worth applying to. I will not guess beyond that.", source: "no matching field" };
}

function verdict(j: any): Answer {
  const reasons: string[] = [];
  reasons.push(`match ${j.score.toFixed(1)}% (${j.verdict})`);
  if ((j.missing || []).length) reasons.push(`missing ${j.missing.slice(0, 3).join(", ")}`);
  else reasons.push("no missing listed skills");
  reasons.push(j.distance_label || "distance unknown");
  reasons.push(`${j.days_left ?? "?"} days left`);
  reasons.push(j.pay_text || "pay not listed");
  const apply = j.score >= 75;
  const change = (j.missing || []).length
    ? `The single thing that most improves your odds: get ${j.missing[0]} onto the resume - it is listed as required for this posting.`
    : "Nothing obvious to fix: every listed skill is already on your resume, so apply early and lead with the closest project.";
  return {
    text: `${apply ? "Yes, apply" : j.score >= 60 ? "Worth applying, with a caveat" : "Not yet"} to ${j.title} at ${j.company}. ${reasons.join(" · ")}. ${apply ? change : `What would have to change: ${(j.missing || []).slice(0, 2).join(" and ") || "the role fit"} would need to be on your resume, or your match needs to reach 60%+ to be worth the application.`}`,
    source: "fields: score, verdict, missing, distance_label, days_left, pay_text",
  };
}
