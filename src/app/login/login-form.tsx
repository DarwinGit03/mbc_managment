"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FeedbackToast } from "@/app/components/feedback";
import { apiErrorMessage } from "@/lib/client/api-error";

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    const formData = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: formData.get("identifier"),
          password: formData.get("password"),
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => null);
        setError(apiErrorMessage(data, "Sign-in is temporarily unavailable. Please try again."));
        return;
      }

      router.replace("/dashboard");
      router.refresh();
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <FeedbackToast message={error} kind="error" onDismiss={() => setError("")} />
      <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
        <div>
          <label className="mb-2 block text-sm font-medium text-stone-800" htmlFor="identifier">
            Email or username
          </label>
          <input
            autoComplete="username"
            className="w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm text-stone-900 outline-none transition placeholder:text-stone-400 focus:border-emerald-800 focus:ring-4 focus:ring-emerald-900/10"
            id="identifier"
            name="identifier"
            placeholder="you@example.com or username"
            required
            type="text"
          />
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between gap-4">
            <label className="text-sm font-medium text-stone-800" htmlFor="password">
              Password
            </label>
            <span className="text-xs text-stone-500">Private to your account</span>
          </div>
          <input
            autoComplete="current-password"
            className="w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm text-stone-900 outline-none transition placeholder:text-stone-400 focus:border-emerald-800 focus:ring-4 focus:ring-emerald-900/10"
            id="password"
            name="password"
            placeholder="Enter your password"
            required
            type="password"
          />
        </div>

        <button
          className="flex w-full items-center justify-center rounded-xl bg-emerald-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800 focus:outline-none focus:ring-4 focus:ring-emerald-900/20 disabled:cursor-wait disabled:opacity-70"
          disabled={isSubmitting}
          type="submit"
        >
          {isSubmitting ? "Signing in…" : "Sign in securely"}
        </button>
        <div className="text-right">
          <Link
            href="/forgot-password"
            className="inline-flex min-h-10 items-center text-sm font-medium text-emerald-800 hover:text-emerald-950 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
          >
            Forgot password?
          </Link>
        </div>
        <p className="text-center text-xs leading-5 text-stone-500">
          Your session is protected with a secure, server-managed cookie.
        </p>
      </form>
    </>
  );
}
