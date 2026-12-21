/** AI mode: calls the Supabase Edge Function. No key in the bundle, no direct provider call. */
import { supabase } from "./supabaseBackend";

export type AiResult = { ok: boolean; answer?: string; model?: string; used?: number; limit?: number; error?: string; retryable?: boolean; fallback?: boolean };

function compactContext(raw: any) {
  const jobs = (raw.jobs || []).slice(0, 12).map((j: any) => ({
    title: j.title, company: j.company, city: j.city, pay: j.pay_text, days_left: j.days_left,
    score: Math.round(j.score * 10) / 10, required: (j.required || []).slice(0, 8), missing: (j.missing || []).slice(0, 6),
    url: j.apply_url,
  }));
  const p = raw.profile || {};
  return {
    profile: { name: p.name, domain: (raw as any).activeDomain || "ece", skills: (p.skills || []).slice(0, 40), education: p.education, projects: p.projects, summary: p.summary },
    postings: jobs,
    note: "Sample postings for a college project. Answer only from this context.",
  };
}

export async function askAI(question: string, raw: any, history: Array<{ role: string; content: string }> = [], lang = "en"): Promise<AiResult> {
  try {
    const ctx = compactContext(raw);
    const body = {
      question: question.slice(0, 2000),
      history: history.slice(-8).map((h) => ({ role: h.role, content: String(h.content).slice(0, 1000) })),
      context: { ...ctx, resume_text: String((raw.profile && (raw.profile.raw_text || raw.profile.summary)) || "").slice(0, 4000), language: lang },
      language: lang,
    };
    // A free model can hang. Cap the wait so the page never sits on "thinking" forever.
    const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 45000));
    const { data, error } = await Promise.race([supabase.functions.invoke("chat", { body }), timeout]) as any;
    if (error) {
      const status = (error as any).status || (error as any).context?.status;
      const msg = String((error as any).message || "");
      if (status === 401 || /not_signed_in/.test(msg)) return { ok: false, error: "Sign in first - the AI mode needs a session." };
      if (status === 429 || /daily_limit/.test(msg)) {
        // The function may report the exact usage with the refusal; keep the counter honest when it does.
        let used: number | undefined, limit: number | undefined;
        try {
          const ctx: any = (error as any).context;
          const body = ctx && typeof ctx.json === "function" ? await ctx.json() : ctx && ctx.body;
          if (body) { used = body.used_today ?? body.used; limit = body.daily_limit ?? body.limit; }
        } catch {}
        return { ok: false, error: "That is today's free limit used up. The data answers below still work, and the model is back tomorrow.", retryable: false, used, limit };
      }
      if (status === 413 || /context_too_large/.test(msg)) return { ok: false, error: "That request carried too much context. Ask about fewer postings at once.", retryable: true };
      return { ok: false, error: "The free model did not answer that time. Try again - the data answers below still work.", retryable: true };
    }
    // The function answers 200 with fallback:true when the model is unavailable. That sentence is
    // not an answer, so hand the turn to the grounded answer and say the model is resting.
    if (data && data.fallback) return { ok: true, fallback: true, used: data.used_today, limit: data.daily_limit } as any;
    if (!data || !data.answer) return { ok: false, error: "The free model returned an empty answer. Try again.", retryable: true };
    return { ok: true, answer: data.answer, model: data.model, used: data.used_today, limit: data.daily_limit };
  } catch (e: any) {
    if (String(e && e.message) === "timeout") return { ok: false, error: "The free model did not answer within 45 seconds. Try again, or read the data answer below.", retryable: true };
    return { ok: false, error: "Could not reach the AI function. Check the connection and try again.", retryable: true };
  }
}
