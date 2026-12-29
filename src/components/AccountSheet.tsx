import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import * as A from "../lib/account";
import { backend, currentAccount, accountFromUser, signOutNow } from "../lib/authAdapter";

const FIELDS: Array<[string, string, string]> = [
  ["name", "Full name", "text"], ["email", "Email", "email"], ["phone", "Phone", "tel"],
  ["college", "College", "text"], ["register", "Register number", "text"],
  ["branch", "Branch", "text"], ["year", "Year", "number"], ["cgpa", "CGPA", "text"], ["city", "City", "text"],
];

export default function AccountSheet({ account, onClose, onSignedIn, onSignedOut }: {
  account: A.Account | null; onClose: () => void; onSignedIn: (a: A.Account) => void; onSignedOut: () => void;
}) {
  const [tab, setTab] = useState<"login" | "signup" | "reset" | "verify">(account ? "login" : "signup");
  const [pending, setPending] = useState("");
  const [code, setCode] = useState("");
  const [form, setForm] = useState<Record<string, string>>({ branch: "ECE", year: "3", city: "Chengalpattu" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const doSignup = async () => {
    setBusy(true);
    try {
      const r = await backend.signUp(form);
      if (!r.ok) { setErrors(r.errors || {}); return; }
      setErrors({}); setPending(r.user!.email); setTab("verify"); setMsg("");
    } finally { setBusy(false); }
  };
  const doLogin = async () => {
    setBusy(true);
    try {
      const r = await backend.signIn(form.email || "", form.password || "");
      if (!r.ok) {
        setErrors({ password: r.error || "Could not sign in." });
        if (r.unconfirmed) { setPending(form.email || ""); setTab("verify"); setMsg("That account has not been confirmed yet."); }
        return;
      }
      setErrors({}); onSignedIn(accountFromUser(r.user)); onClose();
    } finally { setBusy(false); }
  };
  const doResend = async () => {
    const r = await backend.resendConfirmation(pending);
    setMsg(r.note || "Confirmation email sent again.");
  };
  const doSimulate = async () => {
    const r = await backend.simulateConfirm!(pending);
    if (!r.ok) { setMsg("Could not confirm in the stub backend."); return; }
    setMsg("Confirmed. Sign in with the password you set."); setTab("login"); setErrors({});
  };
  const doReset = async () => {
    if ((form.password || "").length < 8) { setErrors({ password: "Use at least 8 characters." }); return; }
    setBusy(true);
    try {
      const err = await A.resetPassword(form.email || "", form.phone || "", form.register || "", form.password || "");
      if (err) { setErrors({ email: err }); return; }
      setMsg("Password changed. Sign in with the new one."); setTab("login"); setErrors({});
    } finally { setBusy(false); }
  };

  return (
    <motion.div className="sheet" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div className="sheetbox acct" initial={{ y: 18, scale: 0.99 }} animate={{ y: 0, scale: 1 }} exit={{ y: 10, opacity: 0 }}
        transition={{ type: "spring", stiffness: 260, damping: 26 }} onClick={(e) => e.stopPropagation()}>
        <div className="sheethead">
          <div><span className="lbl">Account</span><h2>{account ? account.name : "Sign in or create an account"}</h2>
            <span className="dim tiny">{backend.kind === "supabase" ? "Accounts and sessions are handled by Supabase Auth." : "Stub backend: accounts live in this browser only while the Supabase project is being set up."}</span></div>
          <button className="btn ghost" onClick={onClose}>Close</button>
        </div>
        <div className="sheetbody one">
          {account ? (
            <div className="acctbody">
              <div className="kv">{FIELDS.map(([k, label]) => (
                <div key={k}><div className="k">{label}</div><div className="v">{String((account as any)[k] ?? "")}</div></div>))}</div>
              <button className="btn" onClick={async () => { await signOutNow(); onSignedOut(); onClose(); }}>Log out</button>
            </div>
          ) : (
            <>
              <div className="seg" style={{ marginBottom: 14 }}>
                <button aria-pressed={tab === "signup"} onClick={() => { setTab("signup"); setErrors({}); }}>Create account</button>
                <button aria-pressed={tab === "login"} onClick={() => { setTab("login"); setErrors({}); }}>Sign in</button>
                <button aria-pressed={tab === "reset"} onClick={() => { setTab("reset"); setErrors({}); }}>Forgot password</button>
                {tab === "verify" && <button aria-pressed={true}>Verify</button>}
              </div>
              {msg && <div className="note" style={{ marginBottom: 10 }}>{msg}</div>}
              {tab === "verify" ? (
                <div className="acctgrid">
                  <div className="note" style={{ gridColumn: "1 / -1" }}>
                    <b>Check your mail.</b> We sent a confirmation link to <b>{pending}</b>. The account cannot sign in until that link is opened.
                    {backend.kind === "stub" && <> This build runs the stub backend (no mail server yet), so use the simulate button to stand in for clicking the link.</>}
                  </div>
                  <label className="fld" style={{ gridColumn: "1 / -1" }}><span>Email</span>
                    <input type="email" value={pending} onChange={(e) => setPending(e.target.value)} /></label>
                </div>
              ) : (
              <div className="acctgrid">
                {(tab === "signup" ? FIELDS : [["email", "Email", "email"]] as any).map(([k, label, type]: any) => (
                  <label className="fld" key={k}>
                    <span>{label}</span>
                    <input type={type} value={form[k] || ""} onChange={(e) => set(k, e.target.value)} aria-invalid={!!errors[k]} />
                    {errors[k] && <em>{errors[k]}</em>}
                  </label>))}
                {tab === "reset" && <>
                  <label className="fld"><span>Phone</span><input value={form.phone || ""} onChange={(e) => set("phone", e.target.value)} /></label>
                  <label className="fld"><span>Register number</span><input value={form.register || ""} onChange={(e) => set("register", e.target.value)} /></label>
                </>}
                <label className="fld"><span>Password</span><input type="password" value={form.password || ""}
                  onChange={(e) => set("password", e.target.value)} />{errors.password && <em>{errors.password}</em>}</label>
                {tab === "signup" && <label className="fld"><span>Confirm password</span><input type="password"
                  value={form.password2 || ""} onChange={(e) => set("password2", e.target.value)} />{errors.password2 && <em>{errors.password2}</em>}</label>}
              </div>
              )}
              <p className="note" style={{ marginTop: 12 }}>
                {backend.kind === "stub"
                  ? (tab === "reset"
                    ? "Local reset: we check the email, phone and register number you signed up with, then let you set a new password. No email is sent."
                    : tab === "verify"
                      ? "This stub build keeps the account in this browser. No mail leaves it."
                      : "Stub build only: passwords are hashed with PBKDF2 in this browser, with no server and no session token. This build is not the one deployed.")
                  : (tab === "reset"
                    ? "Supabase Auth sends a reset link to that address."
                    : tab === "verify"
                      ? "Supabase Auth sends the confirmation mail. The account cannot sign in until that link is opened."
                      : "Your password goes over HTTPS to Supabase Auth and is never stored in this browser.")}
              </p>
              <div className="acctactions">
                {tab === "verify" ? (<>
                  <button className="btn primary" onClick={doResend}>Resend email</button>
                  {backend.kind === "stub" && <button className="btn" onClick={doSimulate}>Simulate clicking the link</button>}
                  <button className="btn ghost" onClick={() => { setTab("login"); setErrors({}); }}>Back to sign in</button>
                </>) : (
                <button className="btn primary" disabled={busy} aria-busy={busy}
                  onClick={tab === "signup" ? doSignup : tab === "login" ? doLogin : doReset}>
                  {busy ? (tab === "signup" ? "Creating account…" : tab === "login" ? "Signing in…" : "Saving…")
                    : (tab === "signup" ? "Create account" : tab === "login" ? "Sign in" : "Set new password")}
                </button>)}
                <button className="btn ghost" onClick={onClose}>Continue as guest</button>
              </div>
            </>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
