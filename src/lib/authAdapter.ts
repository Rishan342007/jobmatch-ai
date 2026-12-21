/**
 * Auth adapter. One interface, two backends.
 *
 * STUB (active now): everything lives in this browser's localStorage. It exists so the
 * screens, validation and session handling can be built and demoed before the Supabase
 * project keys arrive. It cannot send mail and it is NOT secure - passwords are hashed
 * with PBKDF2 only so nothing is stored in plain text.
 *
 * SUPABASE (next): swap `backend` below for the implementation in supabaseBackend.ts once
 * the project URL + anon key are provided. Supabase Auth then owns passwords, email
 * confirmation and sessions; nothing in this file may keep a password after that swap.
 */
import * as A from "./account";

export type AuthUser = { id: string; name: string; email: string; confirmed: boolean };
export type SignUpResult = { ok: boolean; user?: AuthUser; errors?: Record<string, string>; needsConfirmation?: boolean };
export type SignInResult = { ok: boolean; user?: AuthUser; error?: string; unconfirmed?: boolean };

export interface AuthBackend {
  kind: "stub" | "supabase";
  signUp(f: Record<string, string>): Promise<SignUpResult>;
  signIn(email: string, password: string): Promise<SignInResult>;
  signOut(): Promise<void>;
  currentUser(): AuthUser | null;
  resendConfirmation(email: string): Promise<{ ok: boolean; note?: string }>;
  /** Stub only: pretend the user clicked the link in the mail. */
  simulateConfirm?(email: string): Promise<{ ok: boolean }>;
  saveDetails(email: string, details: Record<string, string>): Promise<{ ok: boolean; errors?: Record<string, string> }>;
  details(email: string): Record<string, string> | null;
  loadProfile?(): Promise<any | null>;
  saveProfile?(p: any): Promise<any>;
  deleteAccount?(): Promise<{ ok: boolean; error?: string; partial?: boolean }>;
}

const SESSION = "jm:session";

const toUser = (a: A.Account | null): AuthUser | null =>
  a ? { id: a.email, name: a.name, email: a.email, confirmed: !!a.verified } : null;

export const stubBackend: AuthBackend = {
  kind: "stub",
  async signUp(f) {
    const errors = A.validateSignup(f);
    if (Object.keys(errors).length) return { ok: false, errors };
    const acct = await A.signup(f);
    return { ok: true, user: toUser(acct)!, needsConfirmation: true };
  },
  async signIn(email, password) {
    const r = await A.login(email, password);
    if (!r.ok) return { ok: false, error: r.error, unconfirmed: !!(r as any).unverified };
    return { ok: true, user: toUser(r.account!)! };
  },
  async signOut() { A.logout(); },
  currentUser() { return toUser(A.current()); },
  async resendConfirmation(email) {
    const code = A.resend(email);
    return { ok: !!code, note: "Stub backend: no mail is sent. Use the simulate button below." };
  },
  async simulateConfirm(email) {
    const code = A.codeFor(email);
    if (!code) return { ok: true };
    const r = A.verify(email, code);
    return { ok: r.ok };
  },
  async saveDetails(email, details) {
    const errs = validateDetails(details);
    if (Object.keys(errs).length) return { ok: false, errors: errs };
    try { localStorage.setItem("jm:details:" + email, JSON.stringify(details)); } catch {}
    return { ok: true };
  },
  details(email) {
    try { return JSON.parse(localStorage.getItem("jm:details:" + email) || "null"); } catch { return null; }
  },
};

export function validateDetails(d: Record<string, string>): Record<string, string> {
  const e: Record<string, string> = {};
  if (!d.name || d.name.trim().split(/\s+/).length < 2) e.name = "Enter your full name (first and last).";
  if (!/^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$/.test(d.email || "")) e.email = "That email does not look right.";
  if (!/^(\+91[\s-]?)?[6-9]\d{9}$/.test((d.phone || "").replace(/[\s-]/g, ""))) e.phone = "Enter a 10-digit Indian mobile number.";
  if (!d.college || d.college.trim().length < 3) e.college = "College is required.";
  if (!/^\d{12,13}$/.test((d.register || "").replace(/\D/g, ""))) e.register = "Register number should be 12 or 13 digits.";
  if (!d.branch) e.branch = "Branch is required.";
  if (!["1", "2", "3", "4"].includes(d.year)) e.year = "Year should be 1 to 4.";
  const cg = parseFloat(d.cgpa); if (isNaN(cg) || cg <= 0 || cg > 10) e.cgpa = "CGPA should be between 0 and 10.";
  if (!d.city || d.city.trim().length < 2) e.city = "City is required.";
  return e;
}

/** The one line to change when the Supabase project is provisioned. */
import { supabaseBackend } from "./supabaseBackend";
export const backend: AuthBackend = supabaseBackend;

/** The account shape the UI renders, from whichever backend is active. */
export function currentAccount(): any {
  if (backend.kind === "supabase") {
    const u = backend.currentUser();
    if (!u) return null;
    const d = backend.details(u.email) || {};
    return { name: u.name || (d.name ?? ""), email: u.email, phone: d.phone ?? "", college: d.college ?? "",
      register: d.register ?? "", branch: d.branch ?? "", year: d.year ?? "", cgpa: d.cgpa ?? "", city: d.city ?? "",
      verified: u.confirmed };
  }
  return A.current();
}

export function accountFromUser(u: any): any {
  if (!u) return null;
  const d = backend.details(u.email) || {};
  return { name: u.name || "", email: u.email, phone: d.phone ?? "", college: d.college ?? "", register: d.register ?? "",
    branch: d.branch ?? "", year: d.year ?? "", cgpa: d.cgpa ?? "", city: d.city ?? "", verified: u.confirmed };
}

export async function signOutNow() { await backend.signOut(); }
export const sessionKey = SESSION;
