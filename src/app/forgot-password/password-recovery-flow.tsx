"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ClipboardEvent,
} from "react";
import Link from "next/link";
import { apiErrorMessage } from "@/lib/client/api-error";

type RecoveryStep = "request" | "verify" | "reset" | "complete";

const emptyCode = ["", "", "", "", "", ""];

export function PasswordRecoveryFlow() {
  const [step, setStep] = useState<RecoveryStep>("request");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState(emptyCode);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [resendAfter, setResendAfter] = useState(0);
  const codeRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (step !== "verify" || resendAfter <= 0) return;
    const timer = window.setTimeout(() => setResendAfter((remaining) => remaining - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendAfter, step]);

  const fullCode = code.join("");
  const passwordChecks = [
    { label: "8 to 72 characters", met: password.length >= 8 && password.length <= 72 },
    { label: "One uppercase letter", met: /[A-Z]/.test(password) },
    { label: "One lowercase letter", met: /[a-z]/.test(password) },
    { label: "One number", met: /[0-9]/.test(password) },
    { label: "One special character", met: /[^A-Za-z0-9]/.test(password) },
  ];
  const strength = passwordChecks.filter((check) => check.met).length;
  const passwordsMatch = password.length > 0 && password === confirmPassword;
  const canReset = passwordChecks.every((check) => check.met) && passwordsMatch;

  async function postJson(url: string, body: Record<string, string>) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(
        apiErrorMessage(data, "Could not complete password recovery. Please try again."),
      );
    }
    return data;
  }

  async function requestCode() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await postJson("/api/auth/password-recovery/request", { email });
      setStep("verify");
      setCode(emptyCode);
      setResendAfter(30);
      setNotice("If an active account matches this email, a new code has been sent.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send a verification code.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await postJson("/api/auth/password-recovery/verify", { email, code: fullCode });
      setStep("reset");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "That code could not be verified.");
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canReset) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await postJson("/api/auth/password-recovery/reset", {
        email,
        code: fullCode,
        password,
      });
      setStep("complete");
      setPassword("");
      setConfirmPassword("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not reset your password.");
    } finally {
      setBusy(false);
    }
  }

  function fillCode(value: string, startAt = 0) {
    const digits = value.replace(/\D/g, "").slice(0, 6);
    if (!digits) return;
    const next = [...emptyCode];
    for (let index = 0; index < digits.length && startAt + index < 6; index += 1) {
      next[startAt + index] = digits[index];
    }
    setCode(next);
    codeRefs.current[Math.min(startAt + digits.length, 5)]?.focus();
  }

  function handleCodeKeyDown(event: KeyboardEvent<HTMLInputElement>, index: number) {
    if (event.key === "Backspace" && !code[index] && index > 0) {
      codeRefs.current[index - 1]?.focus();
    } else if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      codeRefs.current[index - 1]?.focus();
    } else if (event.key === "ArrowRight" && index < 5) {
      event.preventDefault();
      codeRefs.current[index + 1]?.focus();
    }
  }

  function handleCodePaste(event: ClipboardEvent<HTMLInputElement>) {
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "");
    if (!pasted) return;
    event.preventDefault();
    fillCode(pasted);
  }

  const blueButton =
    "flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-[0_8px_18px_rgba(37,99,235,0.18)] transition hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-wait disabled:opacity-65";
  const inputClass =
    "min-h-12 w-full rounded-xl border border-blue-100 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100 disabled:opacity-60";

  return (
    <section className="rounded-[1.75rem] border border-blue-100 bg-white p-5 shadow-[0_16px_48px_rgba(30,64,175,0.08)] sm:p-8">
      {step !== "complete" && (
        <Link
          href={step === "request" ? "/login" : "#"}
          onClick={
            step === "request"
              ? undefined
              : (event) => {
                  event.preventDefault();
                  setStep("request");
                  setError("");
                  setCode(emptyCode);
                }
          }
          className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-blue-700 hover:text-blue-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600"
        >
          <span aria-hidden="true">←</span> {step === "request" ? "Back to sign in" : "Start over"}
        </Link>
      )}

      <div className="mt-7">
        <p className="text-[0.7rem] font-bold uppercase tracking-[0.2em] text-blue-600">
          {step === "request" && "Password recovery"}
          {step === "verify" && "Verify your email"}
          {step === "reset" && "New password"}
          {step === "complete" && "Password updated"}
        </p>
        <h1 className="mt-3 text-3xl font-bold leading-tight tracking-[-0.04em] text-slate-950 sm:text-[2.15rem]">
          {step === "request" && "Forgot your password?"}
          {step === "verify" && "Enter your code"}
          {step === "reset" && "Reset your password"}
          {step === "complete" && "You’re all set."}
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          {step === "request" && "Enter your account email and we’ll send a one-time code."}
          {step === "verify" && (
            <>
              Enter the 6-digit code sent to{" "}
              <strong className="break-all text-slate-900">{email}</strong>.
            </>
          )}
          {step === "reset" && "Choose a strong password you have not used for this account."}
          {step === "complete" &&
            "Your password was changed and existing sessions were signed out."}
        </p>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="mt-5 rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900"
        >
          {notice}
        </p>
      )}

      {step === "request" && (
        <form
          className="mt-7 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void requestCode();
          }}
        >
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-slate-800">Email address</span>
            <input
              autoComplete="email"
              autoFocus
              className={inputClass}
              disabled={busy}
              maxLength={254}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              required
              type="email"
              value={email}
            />
          </label>
          <button className={blueButton} disabled={busy} type="submit">
            {busy ? "Sending code…" : "Send verification code"} <span aria-hidden="true">→</span>
          </button>
          <p className="rounded-xl border border-blue-100 bg-blue-50 px-3.5 py-3 text-xs leading-5 text-slate-600">
            The code expires after 5 minutes. If an account matches this email, check your inbox and
            spam folder.
          </p>
        </form>
      )}

      {step === "verify" && (
        <form className="mt-7 space-y-5" onSubmit={verifyCode}>
          <div className="grid grid-cols-6 gap-2 sm:gap-3" aria-label="6-digit verification code">
            {code.map((digit, index) => (
              <input
                key={index}
                ref={(element) => {
                  codeRefs.current[index] = element;
                }}
                aria-label={`Verification digit ${index + 1}`}
                autoComplete={index === 0 ? "one-time-code" : "off"}
                className="aspect-square min-w-0 rounded-xl border border-blue-100 bg-white text-center text-xl font-semibold text-slate-900 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100 disabled:opacity-60"
                disabled={busy}
                inputMode="numeric"
                maxLength={1}
                onChange={(event) => fillCode(event.target.value, index)}
                onKeyDown={(event) => handleCodeKeyDown(event, index)}
                onPaste={handleCodePaste}
                pattern="[0-9]*"
                required
                type="text"
                value={digit}
              />
            ))}
          </div>
          <button className={blueButton} disabled={busy || fullCode.length !== 6} type="submit">
            {busy ? "Verifying…" : "Verify code"} <span aria-hidden="true">→</span>
          </button>
          <div className="text-center text-xs text-slate-500">
            <button
              className="min-h-10 px-2 font-semibold text-blue-700 hover:text-blue-900 disabled:opacity-60"
              disabled={busy || resendAfter > 0}
              onClick={() => void requestCode()}
              type="button"
            >
              {resendAfter > 0 ? `Resend code in ${resendAfter}s` : "Resend code"}
            </button>
            <p>The verification code expires after 5 minutes.</p>
          </div>
        </form>
      )}

      {step === "reset" && (
        <form className="mt-7 space-y-4" onSubmit={resetPassword}>
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-slate-800">New password</span>
            <input
              autoComplete="new-password"
              className={inputClass}
              disabled={busy}
              maxLength={72}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Create a new password"
              required
              type={showPassword ? "text" : "password"}
              value={password}
            />
          </label>
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-slate-800">
              Confirm new password
            </span>
            <input
              autoComplete="new-password"
              className={inputClass}
              disabled={busy}
              maxLength={72}
              onChange={(event) => setConfirmPassword(event.target.value)}
              placeholder="Enter it again"
              required
              type={showPassword ? "text" : "password"}
              value={confirmPassword}
            />
          </label>
          <button
            className="min-h-10 text-xs font-semibold text-blue-700 hover:text-blue-900"
            onClick={() => setShowPassword((visible) => !visible)}
            type="button"
          >
            {showPassword ? "Hide passwords" : "Show passwords"}
          </button>
          <div>
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Password strength</span>
              <span>
                {strength === 5 ? "Strong" : strength > 2 ? "Getting stronger" : "Add requirements"}
              </span>
            </div>
            <div
              className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100"
              aria-hidden="true"
            >
              <div
                className={`h-full rounded-full transition-all ${strength >= 4 ? "bg-emerald-500" : "bg-blue-500"}`}
                style={{ width: `${strength * 20}%` }}
              />
            </div>
          </div>
          <ul className="grid gap-x-3 gap-y-2 rounded-xl border border-blue-100 bg-blue-50/60 p-4 text-xs min-[420px]:grid-cols-2">
            {passwordChecks.map((check) => (
              <li key={check.label} className={check.met ? "text-emerald-700" : "text-slate-600"}>
                <span className="mr-2" aria-hidden="true">
                  {check.met ? "✓" : "○"}
                </span>
                {check.label}
              </li>
            ))}
            <li className={passwordsMatch ? "text-emerald-700" : "text-slate-600"}>
              <span className="mr-2" aria-hidden="true">
                {passwordsMatch ? "✓" : "○"}
              </span>
              Passwords match
            </li>
          </ul>
          <button className={blueButton} disabled={busy || !canReset} type="submit">
            {busy ? "Saving password…" : "Save new password"} <span aria-hidden="true">→</span>
          </button>
        </form>
      )}

      {step === "complete" && (
        <Link className={`${blueButton} mt-7`} href="/login">
          Go to sign in <span aria-hidden="true">→</span>
        </Link>
      )}
    </section>
  );
}
