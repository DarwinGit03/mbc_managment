"use client";

import { useCallback, useEffect, useState } from "react";
import { FeedbackToast } from "@/app/components/feedback";
import { apiErrorMessage } from "@/lib/client/api-error";

type Invite = {
  guestName: string;
  status: "pending" | "accepted" | "declined" | "attended";
  rsvpOpen: boolean;
  event: {
    title: string;
    description: string | null;
    startsAt: string;
    endsAt: string | null;
    location: string | null;
  };
};

export function GuestRsvp({ token }: { token: string }) {
  const [invite, setInvite] = useState<Invite | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/rsvp/${encodeURIComponent(token)}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not load invitation."));
      setInvite(data.invitation);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load invitation.");
    } finally {
      setLoading(false);
    }
  }, [token]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function respond(status: "accepted" | "declined") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/rsvp/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not save your response."));
      setInvite(data.invitation);
      setNotice(
        status === "accepted"
          ? "Thank you. Your attendance is confirmed."
          : "Your response has been recorded. Thank you for letting us know.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save your response.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#faf9f6] px-5 py-12">
      <FeedbackToast message={error} kind="error" onDismiss={() => setError("")} />
      <FeedbackToast message={notice} kind="success" onDismiss={() => setNotice("")} />
      <section className="w-full max-w-xl rounded-3xl border border-stone-200 bg-white p-7 shadow-sm sm:p-10">
        <div className="grid size-12 place-items-center rounded-2xl bg-emerald-900 text-lg font-bold text-white">
          M
        </div>
        <p className="mt-8 text-xs font-semibold uppercase tracking-[0.18em] text-emerald-800">
          You’re invited
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">
          {loading ? "Loading invitation…" : invite ? invite.event.title : "Invitation"}
        </h1>
        {invite && (
          <>
            <p className="mt-3 text-stone-600">
              Hello {invite.guestName}, we hope you can join us.
            </p>
            <div className="mt-6 space-y-3 rounded-2xl bg-stone-50 p-5 text-sm">
              <p>
                <span className="font-medium">When:</span>{" "}
                {new Date(invite.event.startsAt).toLocaleString([], {
                  dateStyle: "full",
                  timeStyle: "short",
                })}
                {invite.event.endsAt && (
                  <>
                    {" "}
                    – {new Date(invite.event.endsAt).toLocaleTimeString([], { timeStyle: "short" })}
                  </>
                )}
              </p>
              {invite.event.location && (
                <p>
                  <span className="font-medium">Where:</span> {invite.event.location}
                </p>
              )}
              {invite.event.description && (
                <p className="leading-6 text-stone-600">{invite.event.description}</p>
              )}
            </div>
            {invite.rsvpOpen && (invite.status === "pending" || invite.status === "accepted") ? (
              <div className="mt-7">
                <p className="text-sm font-medium">
                  {invite.status === "accepted"
                    ? "Your RSVP is confirmed. Need to change it?"
                    : "Can you join us?"}
                </p>
                <div className="mt-3 flex flex-wrap gap-3">
                  <button
                    disabled={busy}
                    onClick={() => void respond("accepted")}
                    className="rounded-xl bg-emerald-900 px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50"
                  >
                    {busy ? "Saving…" : "Yes, I’ll be there"}
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => void respond("declined")}
                    className="rounded-xl border border-stone-200 px-5 py-2.5 text-sm font-medium disabled:opacity-50"
                  >
                    I can’t make it
                  </button>
                </div>
              </div>
            ) : (
              <p className="mt-7 rounded-xl bg-stone-50 p-4 text-sm text-stone-600">
                {invite.status === "declined"
                  ? "Your response is recorded. Please contact the church if it needs to change."
                  : invite.status === "attended"
                    ? "Thank you for joining us."
                    : "RSVP is closed for this event."}
              </p>
            )}
          </>
        )}
        <p className="mt-8 border-t border-stone-100 pt-5 text-xs leading-5 text-stone-400">
          This secure invitation link is for the invited guest. You do not need a church account to
          RSVP.
        </p>
      </section>
    </main>
  );
}
