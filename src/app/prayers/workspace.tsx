"use client";

import Link from "next/link";
import { BrandLogo } from "@/app/components/brand-logo";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { Role } from "@/lib/domain";
import { LogoutButton } from "@/app/dashboard/logout-button";
import { Pagination, TABLE_PAGE_SIZE } from "../components/pagination";
import { FeedbackToast } from "../components/feedback";
import { apiErrorMessage } from "@/lib/client/api-error";

type Prayer = {
  id: number;
  userId: number;
  displayName: string;
  message: string;
  status: "new" | "praying" | "answered";
  createdAt: string;
};
const statusStyle = {
  new: "bg-amber-50 text-amber-800",
  praying: "bg-sky-50 text-sky-800",
  answered: "bg-emerald-50 text-emerald-800",
};

export function PrayersWorkspace({ displayName, role }: { displayName: string; role: Role }) {
  const staff = role === "admin" || role === "leader";
  const canManageStatus = role === "admin";
  const [requests, setRequests] = useState<Prayer[]>([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [page, setPage] = useState(1);
  const currentPage = Math.min(page, Math.max(1, Math.ceil(requests.length / TABLE_PAGE_SIZE)));
  const pageRequests = requests.slice(
    (currentPage - 1) * TABLE_PAGE_SIZE,
    currentPage * TABLE_PAGE_SIZE,
  );
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/prayers", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not load prayer requests."));
      setRequests(data.requests);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load prayer requests.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/prayers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not send your request."));
      setMessage("");
      setPage(1);
      setNotice("Your prayer request was sent privately to the church prayer team.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send your request.");
    } finally {
      setSaving(false);
    }
  }

  async function setStatus(request: Prayer, status: Prayer["status"]) {
    try {
      const response = await fetch(`/api/prayers/${request.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not update request."));
      setRequests((items) =>
        items.map((item) => (item.id === request.id ? { ...item, status } : item)),
      );
      setNotice(
        `Prayer request marked ${status === "answered" ? "answered" : status === "praying" ? "being prayed for" : "new"}.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update request.");
    }
  }

  return (
    <main className="min-h-screen bg-[#faf9f6] text-stone-900">
      <FeedbackToast message={error} kind="error" onDismiss={() => setError("")} />
      <FeedbackToast message={notice} kind="success" onDismiss={() => setNotice("")} />
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link href="/dashboard" className="flex items-center gap-3">
            <BrandLogo />
            <span>
              <span className="block text-sm font-semibold">MBC Management</span>
              <span className="block text-xs text-stone-500">Prayer space</span>
            </span>
          </Link>
          <div className="flex items-center gap-4">
            <span className="hidden text-sm sm:inline">
              {displayName} · <span className="capitalize">{role}</span>
            </span>
            <LogoutButton />
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-5xl px-6 py-9 sm:py-12">
        <Link href="/dashboard" className="text-sm text-emerald-800 hover:underline">
          ← Workspace
        </Link>
        <div className="mt-7">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-800">
            {staff ? "Pastoral care" : "We are here with you"}
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">
            {staff ? "Prayer requests" : "Prayer support"}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-500">
            {staff
              ? "Anyone with an account can submit a request. Requests are visible to the church prayer team and the person who sent each one."
              : "Share what you would like prayer for. Your request is private to the church prayer team and your own account."}
          </p>
        </div>
        <form
          onSubmit={submit}
          className="mt-7 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
        >
          <label className="block">
            <span className="text-sm font-semibold">What would you like prayer for?</span>
            <textarea
              required
              minLength={3}
              maxLength={3000}
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Share only what you feel comfortable sharing…"
              className="mt-3 w-full resize-y rounded-xl border border-stone-200 px-4 py-3 text-sm leading-6 outline-none focus:border-emerald-700"
            />
            <span className="mt-2 block text-xs text-stone-400">
              Only you and the church prayer team can see this request.
            </span>
          </label>
          <div className="mt-4 flex justify-end">
            <button
              disabled={saving}
              className="rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
            >
              {saving ? "Sending…" : "Send prayer request"}
            </button>
          </div>
        </form>
        <section className="mt-7">
          <div className="mb-4 flex items-end justify-between">
            <div>
              <h2 className="font-semibold">{staff ? "Prayer team inbox" : "Your requests"}</h2>
              <p className="mt-1 text-sm text-stone-500">
                {staff
                  ? canManageStatus
                    ? "Manage request status as your team follows up."
                    : "Review member requests. Only admins can change status."
                  : "Only you can view the requests you sent."}
              </p>
            </div>
          </div>
          {loading ? (
            <p className="rounded-2xl border border-stone-200 bg-white py-12 text-center text-sm text-stone-500">
              Loading requests…
            </p>
          ) : requests.length === 0 ? (
            <div className="rounded-2xl border border-stone-200 bg-white py-12 text-center">
              <p className="font-medium">No prayer requests yet</p>
              <p className="mt-1 text-sm text-stone-500">
                {staff
                  ? "New requests will appear here."
                  : "If something is on your heart, you can share it above."}
              </p>
            </div>
          ) : (
            <>
              <div className="space-y-3">
                {pageRequests.map((request) => (
                  <article
                    key={request.id}
                    className="rounded-2xl border border-stone-200 bg-white p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-medium">
                          {staff && <span>{request.displayName} · </span>}
                          {new Date(request.createdAt).toLocaleDateString([], {
                            dateStyle: "medium",
                          })}
                        </p>
                        <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-stone-700">
                          {request.message}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${statusStyle[request.status]}`}
                      >
                        {request.status === "new"
                          ? "New"
                          : request.status === "praying"
                            ? "Praying"
                            : "Answered"}
                      </span>
                    </div>
                    {canManageStatus && (
                      <label className="mt-4 flex items-center gap-2 text-xs text-stone-500">
                        Prayer team status
                        <select
                          value={request.status}
                          onChange={(e) =>
                            void setStatus(request, e.target.value as Prayer["status"])
                          }
                          className="rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-xs"
                        >
                          <option value="new">New</option>
                          <option value="praying">Praying</option>
                          <option value="answered">Answered</option>
                        </select>
                      </label>
                    )}
                  </article>
                ))}
              </div>
              <Pagination
                currentPage={currentPage}
                totalItems={requests.length}
                onPageChange={setPage}
                itemLabel="requests"
              />
            </>
          )}
        </section>
      </div>
    </main>
  );
}
