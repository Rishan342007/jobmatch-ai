/**
 * Supabase Auth + profiles. Passwords, email confirmation and sessions are owned by Supabase;
 * nothing here stores or hashes a password. The anon/publishable key is safe in the bundle.
 */
import { createClient } from "@supabase/supabase-js";
import type { AuthBackend, AuthUser, SignUpResult, SignInResult } from "./authAdapter";

const URL = "https://kfjeacpodssylsxigbfo.supabase.co";
const KEY = "sb_publishable_hCwTLMBqfhiHnY_AnPj5Hg_d1R8_aXz";

export const supabase = createClient(URL, KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });

// Keep the current user in a module variable so synchronous UI reads work.
let cachedUser: any = null;
supabase.auth.getSession().then(({ data }) => { cachedUser = data.session ? data.session.user : null; });
supabase.auth.onAuthStateChange((_e, session) => { cachedUser = session ? session.user : null; });

/** Subscribe to Supabase auth changes (email link landing, token refresh, sign-out). */
export function onAuthChange(cb: () => void): () => void {
  const { data } = supabase.auth.onAuthStateChange(() => { cb(); });
  return () => { data.subscription.unsubscribe(); };
}

/** Read the session that detectSessionInUrl may have just established. */
export async function sessionUser(): Promise<AuthUser | null> {
  const { data } = await supabase.auth.getSession();
  return data.session ? toUser(data.session.user) : null;
}

const toUser = (u: any): AuthUser => ({
  id: u.id, email: u.email || "",
  name: (u.user_metadata && (u.user_metadata.display_name || u.user_metadata.full_name)) || (u.email || "").split("@")[0],
  confirmed: !!u.email_confirmed_at,
});

export const supabaseBackend: AuthBackend = {
  kind: "supabase",
  async signUp(f) {
    const { data, error } = await supabase.auth.signUp({
      email: (f.email || "").trim().toLowerCase(),
      password: f.password || "",
      options: { data: { display_name: (f.name || "").trim() }, emailRedirectTo: window.location.origin + window.location.pathname },
    });
    if (error) {
      const msg = error.message.toLowerCase();
      const code = String((error as any).code || "") + " " + String((error as any).status || "");
      if (code.includes("429") || msg.includes("rate limit") || msg.includes("too many")) {
        return { ok: false, errors: { email: "Too many attempts from this network in the last hour. Supabase is throttling sign-ups; wait a few minutes and try again." } } as SignUpResult;
      }
      if (msg.includes("over_email_send_rate_limit") || msg.includes("email rate limit")) {
        return { ok: false, errors: { email: "This project can send only 2 confirmation emails per hour. Try again after the hour resets." } } as SignUpResult;
      }
      const errors: Record<string, string> = {};
      if (msg.includes("already registered") || msg.includes("already been registered")) errors.email = "An account with this email already exists. Sign in instead.";
      else if (msg.includes("password")) errors.password = error.message;
      else if (msg.includes("email")) errors.email = error.message;
      else errors.email = error.message;
      return { ok: false, errors } as SignUpResult;
    }
    // With email confirmation ON, signUp returns no session: the account exists but is unconfirmed.
    const user = data.user ? toUser(data.user) : null;
    return { ok: true, user: user || undefined, needsConfirmation: !data.session };
  },
  async signIn(email, password) {
    const { data, error } = await supabase.auth.signInWithPassword({ email: (email || "").trim().toLowerCase(), password: password || "" });
    if (error) {
      const unconfirmed = /confirm/i.test(error.message) || (error as any).code === "email_not_confirmed";
      return { ok: false, error: unconfirmed ? "This account is not confirmed yet. Open the link in the confirmation email, then sign in." : "Wrong password. Check the password and try again.", unconfirmed } as SignInResult;
    }
    cachedUser = data.user;
    return { ok: true, user: toUser(data.user) };
  },
  async signOut() { await supabase.auth.signOut(); cachedUser = null; },
  currentUser() {
    return cachedUser ? toUser(cachedUser) : null;
  },
  async resendConfirmation(email) {
    const { error } = await supabase.auth.resend({ type: "signup", email: (email || "").trim().toLowerCase(), options: { emailRedirectTo: window.location.origin + window.location.pathname } });
    if (error) return { ok: false, note: error.message };
    return { ok: true, note: "Confirmation email sent again. This project allows 2 emails per hour, so a second request in the same hour may not arrive." };
  },
  async saveDetails(email, details) {
    const { data: sess } = await supabase.auth.getSession();
    const id = sess.session && sess.session.user.id;
    if (!id) return { ok: false, errors: { email: "Sign in first." } };
    const row: any = {
      id, email: (details.email || email).trim().toLowerCase(), display_name: details.name || null,
      phone: details.phone || null, location: details.city || null, education: details.college || null,
      summary: null, updated_at: new Date().toISOString(),
      extra: { register: details.register, branch: details.branch, year: details.year, cgpa: details.cgpa, city: details.city, domain: details.domain || "ece" },
    };
    const { error } = await supabase.from("profiles").upsert(row, { onConflict: "id" });
    if (error) return { ok: false, errors: { email: error.message } };
    if (details.name) await supabase.auth.updateUser({ data: { name: details.name } });
    return { ok: true };
  },
  async saveProfile(p: any) {
    const { data: sess } = await supabase.auth.getSession();
    const id = sess.session && sess.session.user.id;
    if (!id) return { ok: false, error: "Sign in first." };
    const extra = { ...(p.extra || {}), projects: p.projects || [], domain: p.domain || (p.extra && p.extra.domain) || "ece",
      cgpa: p.cgpa || (p.extra && p.extra.cgpa) || "", register: p.register || "", branch: p.branch || "", year: p.year || "", city: p.city || "" };
    const row: any = {
      id, email: (p.email || "").trim().toLowerCase() || null, display_name: p.name || null,
      phone: p.phone || null, location: p.city || null,
      education: p.college || (Array.isArray(p.education) ? p.education[0] : p.education) || null,
      summary: p.summary || null, skills: p.skills || [], resume_text: p.raw_text || null,
      target_role: p.target_role || null, updated_at: new Date().toISOString(), extra,
    };
    const { error } = await supabase.from("profiles").upsert(row, { onConflict: "id" });
    return error ? { ok: false, error: error.message } : { ok: true };
  },
  async loadProfile() {
    const { data: sess } = await supabase.auth.getSession();
    const id = sess.session && sess.session.user.id;
    if (!id) return null;
    const { data, error } = await supabase.from("profiles").select("*").eq("id", id).maybeSingle();
    if (error || !data) return null;
    const extra = data.extra || {};
    return {
      name: data.display_name || "", email: data.email || "", phone: data.phone || "",
      skills: data.skills || [], summary: data.summary || "", education: data.education ? [data.education] : [],
      projects: extra.projects || [], target_role: data.target_role || "", domain: extra.domain || "",
      college: data.education || "", cgpa: extra.cgpa || "", register: extra.register || "", branch: extra.branch || "",
      year: extra.year || "", city: data.location || "",
    };
  },
  async deleteAccount() {
    // The server function owns this: it resolves the caller from the JWT, deletes the rows
    // and then the auth user. The client never deletes rows itself and never trusts a body id.
    const { data, error } = await supabase.functions.invoke("delete-account", { body: {} });
    if (error) {
      const status = (error as any).status || (error as any).context?.status;
      const msg = String((error as any).message || "");
      if (status === 401 || /invalid_token|missing_token/.test(msg)) return { ok: false, error: "Your session is no longer valid. Sign in again and retry the deletion." };
      if (/row_delete_failed/.test(msg)) return { ok: false, error: "Your data could not be deleted, so nothing was removed and your account is unchanged. Try again in a moment." };
      if (/auth_delete_failed/.test(msg)) return { ok: false, error: "Your rows were deleted but the account itself was not. Contact support before signing out - your account is in a partial state." };
      return { ok: false, error: `Deletion failed: ${msg || "unknown error"}. Nothing was changed; you are still signed in.` };
    }
    if (!data || data.success !== true) return { ok: false, error: "Deletion did not confirm success, so your session is kept. Nothing was changed." };
    await supabase.auth.signOut(); cachedUser = null;
    return { ok: true, deleted: data.deleted_rows };
  },
  details(email) {
    const meta = cachedUser && cachedUser.user_metadata;
    return (meta && meta.details) || null;
  },
};

/**
 * The background loop's output. Read-only, and defensive on purpose: the tables
 * may not exist yet, may be empty, or the network may be down. Every caller gets
 * either real rows or an explicit "nothing yet" - never a guess.
 */
export type AgentRun = { id: number; started_at: string; finished_at: string | null; status: string; postings_scored: number; findings: number; note: string | null };
export type AgentFinding = { id: number; run_id: number; kind: string; posting_id: string | null; title: string | null; company: string | null; score: number | null; days_left: number | null; reason: string; created_at: string };

export async function loadAgentLoop(): Promise<{ ok: boolean; runs: AgentRun[]; findings: AgentFinding[]; error?: string }> {
  try {
    const [runs, findings] = await Promise.all([
      supabase.from("agent_runs").select("id,started_at,finished_at,status,postings_scored,findings,note").order("started_at", { ascending: false }).limit(8),
      supabase.from("agent_findings").select("id,run_id,kind,posting_id,title,company,score,days_left,reason,created_at").order("created_at", { ascending: false }).limit(60),
    ]);
    if (runs.error && findings.error) return { ok: false, runs: [], findings: [], error: runs.error.message };
    return { ok: true, runs: (runs.data ?? []) as AgentRun[], findings: (findings.data ?? []) as AgentFinding[] };
  } catch (e) {
    return { ok: false, runs: [], findings: [], error: String((e as Error)?.message ?? e) };
  }
}
