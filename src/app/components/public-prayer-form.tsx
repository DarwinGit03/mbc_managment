"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { FeedbackToast } from "@/app/components/feedback";
import { apiErrorMessage } from "@/lib/client/api-error";
import { uppercaseText } from "@/lib/text-format";

export function PublicPrayerForm({ prayerTeam }: { prayerTeam: string }) {
  const router = useRouter();
  const submitLock = useRef(false);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [visibility, setVisibility] = useState<"private" | "public">("private");
  const [website, setWebsite] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitLock.current) return;
    submitLock.current = true;
    setSaving(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/api/prayers/public", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, message, website, visibility }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(apiErrorMessage(data, "Could not send your prayer request."));
      }

      setName("");
      setMessage("");
      setWebsite("");
      setVisibility("private");
      setNotice(
        visibility === "public"
          ? "Your request is now public below. Your name will not be shown."
          : "Your request was sent privately to the church prayer team.",
      );
      if (visibility === "public") router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send your prayer request.");
    } finally {
      submitLock.current = false;
      setSaving(false);
    }
  }

  return (
    <section
      id="prayer-support"
      className="rounded-3xl border border-[#d8e1ef] bg-white p-6 shadow-sm sm:p-8"
    >
      <FeedbackToast message={error} kind="error" onDismiss={() => setError("")} />
      <FeedbackToast message={notice} kind="success" onDismiss={() => setNotice("")} />
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#27377f]">
        Prayer and support
      </p>
      <h2 className="mt-2 text-2xl font-semibold tracking-tight">How can we pray for you?</h2>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-600">
        Share only what you are comfortable sharing. Your request is sent to the {prayerTeam};
        visitors cannot search or view member records.
      </p>
      <form onSubmit={submit} className="mt-6 space-y-4">
        <label className="block max-w-md">
          <span className="mb-1.5 block text-sm font-medium">Your name (optional)</span>
          <input
            disabled={saving}
            autoComplete="name"
            maxLength={160}
            value={name}
            onChange={(event) => setName(uppercaseText(event.target.value))}
            className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-[var(--brand)]"
            placeholder="Leave blank to stay anonymous"
          />
        </label>
        <fieldset className="rounded-xl border border-stone-200 p-4">
          <legend className="px-1 text-sm font-medium">How should we share this request?</legend>
          <div className="mt-2 space-y-3">
            <label className="flex items-start gap-3 text-sm">
              <input
                disabled={saving}
                type="radio"
                name="prayer-visibility"
                checked={visibility === "private"}
                onChange={() => setVisibility("private")}
                className="mt-1 accent-[#27377f]"
              />
              <span>
                <span className="block font-medium">Private</span>
                <span className="mt-0.5 block text-xs text-stone-500">
                  Only the church prayer team can read it.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-3 text-sm">
              <input
                disabled={saving}
                type="radio"
                name="prayer-visibility"
                checked={visibility === "public"}
                onChange={() => setVisibility("public")}
                className="mt-1 accent-[#27377f]"
              />
              <span>
                <span className="block font-medium">Public</span>
                <span className="mt-0.5 block text-xs text-stone-500">
                  The request text will appear publicly below as soon as it is sent. Your name is
                  never shown.
                </span>
              </span>
            </label>
          </div>
        </fieldset>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">Prayer request *</span>
          <textarea
            disabled={saving}
            required
            minLength={3}
            maxLength={3000}
            rows={5}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            className="w-full resize-y rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm leading-6 outline-none focus:border-[var(--brand)]"
            placeholder="Write your request here..."
          />
        </label>
        <label
          aria-hidden="true"
          className="pointer-events-none absolute -left-[10000px] top-auto h-px w-px overflow-hidden"
        >
          Website
          <input
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
          />
        </label>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-stone-500">
            Please avoid including passwords, financial details, or information about someone else
            without their permission.
          </p>
          <button
            type="submit"
            disabled={saving}
            aria-busy={saving}
            className="shrink-0 rounded-xl bg-[var(--brand-button)] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[var(--brand-hover)] disabled:opacity-50"
          >
            {saving ? "Sending request…" : "Send prayer request"}
          </button>
        </div>
      </form>
    </section>
  );
}
