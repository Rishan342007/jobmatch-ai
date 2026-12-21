/** Device-local accounts. There is no server: data lives in this browser only. */
export interface Account {
  name: string; email: string; phone: string; college: string; register: string;
  branch: string; year: string; cgpa: string; city: string;
  salt: string; hash: string; created: string;
  verified: boolean; code?: string; code_at?: string;
}
const KEY = "jm:accounts";

const read = (): Account[] => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; } };
const write = (a: Account[]) => localStorage.setItem(KEY, JSON.stringify(a));

export async function hashPassword(password: string, salt: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: enc.encode(salt), iterations: 120000, hash: "SHA-256" }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const salt = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

export type Errors = Record<string, string>;

/** Password strength: length, mixed case, a digit and a symbol. Returns a 0-4 score plus the first failing rule. */
export function strength(pw: string): { score: number; problem: string | null } {
  const rules: Array<[boolean, string]> = [
    [(pw || "").length >= 8, "Use at least 8 characters."],
    [/[a-z]/.test(pw) && /[A-Z]/.test(pw), "Mix upper and lower case."],
    [/\d/.test(pw), "Add at least one number."],
    [/[^A-Za-z0-9]/.test(pw), "Add at least one symbol."],
  ];
  const score = rules.filter(([ok]) => ok).length;
  const first = rules.find(([ok]) => !ok);
  return { score, problem: first ? first[1] : null };
}

export function newCode(): string { return String(Math.floor(100000 + Math.random() * 900000)); }

export function validateSignup(f: Record<string, string>): Errors {
  const e: Errors = {};
  if (!f.name || f.name.trim().split(/\s+/).length < 2) e.name = "Enter your full name (first and last).";
  if (!/^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$/.test(f.email || "")) e.email = "That email does not look right.";
  if ((f.phone || "").replace(/\D/g, "").length !== 10 && !/^\+91\d{10}$/.test((f.phone || "").replace(/\s/g, "")))
    e.phone = "Enter a 10-digit mobile number.";
  if (!/^\d{12,13}$/.test((f.register || "").replace(/\D/g, ""))) e.register = "Register number should be 12 or 13 digits.";
  if (!f.college) e.college = "College is required.";
  if (!f.branch) e.branch = "Branch is required.";
  if (!["1", "2", "3", "4"].includes(f.year)) e.year = "Year should be 1 to 4.";
  const cg = parseFloat(f.cgpa);
  if (isNaN(cg) || cg <= 0 || cg > 10) e.cgpa = "CGPA should be between 0 and 10.";
  if (!f.city) e.city = "City is required.";
  const st = strength(f.password || "");
  if (st.problem) e.password = st.problem;
  if (f.password !== f.password2) e.password2 = "Passwords do not match.";
  if (read().some((a) => a.email.toLowerCase() === (f.email || "").toLowerCase())) e.email = "An account with this email already exists on this device.";
  return e;
}

export async function signup(f: Record<string, string>): Promise<Account> {
  const s = salt();
  const acct: Account = {
    name: f.name.trim(), email: f.email.trim().toLowerCase(), phone: f.phone.trim(), college: f.college.trim(),
    register: f.register.trim(), branch: f.branch, year: f.year, cgpa: f.cgpa, city: f.city.trim(),
    salt: s, hash: await hashPassword(f.password, s), created: new Date().toISOString(),
    verified: false, code: newCode(), code_at: new Date().toISOString(),
  };
  write([...read(), acct]);
  return acct;
}

/** Sample-only step: the code is shown on screen because there is no mail server. */
export function verify(email: string, code: string): { ok: boolean; error?: string; account?: Account } {
  const all = read();
  const i = all.findIndex((a) => a.email === email.trim().toLowerCase());
  if (i < 0) return { ok: false, error: "No account with that email on this device." };
  if (all[i].verified) return { ok: true, account: all[i] };
  if ((code || "").trim() !== all[i].code) return { ok: false, error: "That code does not match. Check the six digits." };
  all[i] = { ...all[i], verified: true, code: undefined };
  write(all);
  return { ok: true, account: all[i] };
}

export function codeFor(email: string): string | null {
  const a = read().find((x) => x.email === email.trim().toLowerCase());
  return a && !a.verified ? a.code || null : null;
}

export function resend(email: string): string | null {
  const all = read();
  const i = all.findIndex((a) => a.email === email.trim().toLowerCase());
  if (i < 0) return null;
  all[i] = { ...all[i], code: newCode(), code_at: new Date().toISOString() };
  write(all);
  return all[i].code || null;
}

export async function login(email: string, password: string): Promise<{ ok: boolean; error?: string; account?: Account; unverified?: boolean }> {
  const acct = read().find((a) => a.email === email.trim().toLowerCase());
  if (!acct) return { ok: false, error: "No account with that email on this device." };
  const h = await hashPassword(password, acct.salt);
  if (h !== acct.hash) return { ok: false, error: "Wrong password. Check the password and try again." };
  if (!acct.verified) return { ok: false, error: "This account is not verified yet. Enter the 6-digit code to finish signing up.", unverified: true, account: acct } as any;
  localStorage.setItem("jm:session", acct.email);
  return { ok: true, account: acct };
}

export function current(): Account | null {
  const email = localStorage.getItem("jm:session");
  if (!email) return null;
  return read().find((a) => a.email === email) || null;
}
export function logout() { localStorage.removeItem("jm:session"); }

export function identityError(email: string, phone: string, register: string): string | null {
  const acct = read().find((a) => a.email === email.trim().toLowerCase());
  if (!acct) return "No account with that email on this device.";
  if (acct.phone.replace(/\D/g, "").slice(-10) !== phone.replace(/\D/g, "").slice(-10) ||
      acct.register.replace(/\D/g, "") !== register.replace(/\D/g, ""))
    return "Those details do not match the account.";
  return null;
}

export async function resetPassword(email: string, phone: string, register: string, password: string): Promise<string | null> {
  const bad = identityError(email, phone, register);
  if (bad) return bad;
  const all = read();
  const i = all.findIndex((a) => a.email === email.trim().toLowerCase());
  const s = salt();
  all[i] = { ...all[i], salt: s, hash: await hashPassword(password, s) };
  write(all);
  return null;
}
