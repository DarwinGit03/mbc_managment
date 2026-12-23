"use client";

import { useState, type FormEvent } from "react";
import { apiErrorMessage } from "@/lib/client/api-error";
import { uppercaseText } from "@/lib/text-format";
import type { PublicPrayerRequest } from "@/lib/server/public-site";

export function PublicPrayerWall({ requests }: { requests: PublicPrayerRequest[] }) {
  const [visibleCount, setVisibleCount] = useState(5);
  if (!requests.length) return null;

  return (
    <section
      aria-labelledby="shared-prayers-heading"
      className="mb-10 rounded-3xl border border-[#d8e1ef] bg-white p-6 shadow-sm sm:p-8"
    >
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#27377f]">
        Community prayers
      </p>
      <h2 id="shared-prayers-heading" className="mt-2 text-2xl font-semibold tracking-tight">
        Prayer requests
      </h2>
      <p className="mt-2 text-sm text-stone-600">
        Prayer requests are shared by request. Prayer authors are not identified. Comments can use a
        name or remain anonymous.
      </p>
      <div className="mt-5 space-y-4">
        {requests.slice(0, visibleCount).map((request) => (
          <PublicPrayerCard key={request.id} request={request} />
        ))}
      </div>
      {requests.length > 5 && (
        <button
          type="button"
          className="mt-5 text-sm font-semibold text-[#27377f] hover:underline"
          onClick={() => setVisibleCount((count) => (count >= requests.length ? 5 : count + 5))}
        >
          {visibleCount >= requests.length
            ? "Show fewer"
            : `See more (${Math.min(5, requests.length - visibleCount)} more)`}
        </button>
      )}
    </section>
  );
}

function PublicPrayerCard({ request }: { request: PublicPrayerRequest }) {
  const [comments, setComments] = useState(request.comments);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch(`/api/prayers/${request.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, message, website }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(apiErrorMessage(data, "Could not submit your comment."));
      }

      setName("");
      setMessage("");
      setWebsite("");
      setComments((current) => [...current, data.comment]);
      setNotice("Your comment was shared.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not submit your comment.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <article className="rounded-2xl bg-[#f5f7fb] p-4 sm:p-5">
      <p className="text-xs text-stone-500">
        {new Date(request.createdAt).toLocaleDateString("en-PH", {
          timeZone: "Asia/Manila",
          dateStyle: "medium",
        })}
      </p>
      <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-stone-700">{request.message}</p>

      {comments.length > 0 && (
        <div className="mt-4 space-y-2 border-l-2 border-[#cbd5e5] pl-3 sm:pl-4">
          {comments.map((comment) => (
            <div key={comment.id} className="rounded-xl bg-white p-3">
              <p className="text-xs font-semibold text-stone-700">
                {comment.displayName || "Anonymous"}
                <span className="ml-2 font-normal text-stone-400">
                  {new Date(comment.createdAt).toLocaleDateString("en-PH", {
                    timeZone: "Asia/Manila",
                    dateStyle: "medium",
                  })}
                </span>
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-stone-600">
                {comment.message}
              </p>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={submit} className="mt-4 space-y-2">
        <div className="grid gap-2 sm:grid-cols-[minmax(10rem,0.35fr)_minmax(0,1fr)]">
          <label>
            <span className="sr-only">Your name (optional)</span>
            <input
              value={name}
              onChange={(event) => setName(uppercaseText(event.target.value))}
              maxLength={120}
              placeholder="Name or leave blank for anonymous"
              className="min-h-10 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#27377f]"
            />
          </label>
          <label>
            <span className="sr-only">Write a supportive comment</span>
            <textarea
              required
              value={message}
              onChange={(event) => setMessage(uppercaseText(event.target.value))}
              minLength={2}
              maxLength={1200}
              rows={2}
              placeholder="Leave a supportive comment..."
              className="min-h-10 w-full resize-y rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#27377f]"
            />
          </label>
        </div>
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-stone-500">
            Choose a name or leave it blank to comment anonymously.
          </p>
          <button
            type="submit"
            disabled={saving}
            className="min-h-10 rounded-xl bg-[var(--brand-button)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--brand-hover)] disabled:opacity-50"
          >
            {saving ? "Submitting..." : "Comment"}
          </button>
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="text-sm text-emerald-800">
            {notice}
          </p>
        )}
      </form>
    </article>
  );
}
