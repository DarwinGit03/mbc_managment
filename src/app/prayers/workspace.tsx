"use client";

import Link from "next/link";
import { BrandLogo } from "@/app/components/brand-logo";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { Role } from "@/lib/domain";
import { LogoutButton } from "@/app/dashboard/logout-button";
import { Pagination } from "../components/pagination";
import { FeedbackToast, useConfirmDialog } from "../components/feedback";
import { apiErrorMessage } from "@/lib/client/api-error";
import type { ModuleActionAccess } from "@/lib/server/module-access";

type PrayerComment = {
  id: number;
  displayName: string | null;
  message: string;
  createdAt: string;
};

type Prayer = {
  id: number;
  userId: number | null;
  displayName: string;
  message: string;
  status: "new" | "praying" | "answered";
  visibility: "private" | "public";
  createdAt: string;
  comments: PrayerComment[];
};
const statusStyle = {
  new: "bg-amber-50 text-amber-800",
  praying: "bg-sky-50 text-sky-800",
  answered: "bg-emerald-50 text-emerald-800",
};

export function PrayersWorkspace({
  displayName,
  role,
  permissions,
}: {
  displayName: string;
  role: Role;
  permissions: ModuleActionAccess;
}) {
  const staff = role === "admin" || role === "leader";
  const canManageStatus = role === "admin" && permissions.update;
  const { confirm, dialog } = useConfirmDialog();
  const [requests, setRequests] = useState<Prayer[]>([]);
  const [message, setMessage] = useState("");
  const [visibility, setVisibility] = useState<"private" | "public">("private");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [page, setPage] = useState(1);
  const [bucket, setBucket] = useState<"active" | "answered">("active");
  const [search, setSearch] = useState("");
  const [totalItems, setTotalItems] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);
  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({
      page: String(page),
      bucket,
    });
    if (search.trim()) params.set("q", search.trim());
    try {
      const response = await fetch(`/api/prayers?${params}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not load prayer requests."));
      setRequests(data.requests);
      setTotalItems(data.totalItems);
      setPage(data.page);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load prayer requests.");
    } finally {
      setLoading(false);
    }
  }, [bucket, page, search]);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), search.trim() ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [load, refreshKey, search]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/prayers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, visibility }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not send your request."));
      setMessage("");
      setVisibility("private");
      setPage(1);
      setBucket("active");
      setRefreshKey((current) => current + 1);
      setNotice(
        visibility === "public"
          ? "Your request is now public on the church homepage. Your name is not shown."
          : "Your prayer request was sent privately to the church prayer team.",
      );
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
      setNotice(
        `Prayer request marked ${status === "answered" ? "answered" : status === "praying" ? "being prayed for" : "new"}.`,
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update request.");
    }
  }

  async function moveToRecycleBin(request: Prayer) {
    const accepted = await confirm({
      title: "Move prayer request to the recycle bin?",
      message: "Admins can restore it for 30 days before it is permanently removed.",
      confirmLabel: "Move to recycle bin",
      danger: true,
    });
    if (!accepted) return;
    try {
      const response = await fetch(`/api/prayers/${request.id}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok)
        throw new Error(apiErrorMessage(data, "Could not move this prayer request."));
      setNotice("Prayer request moved to the recycle bin.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not move this prayer request.");
    }
  }

  async function removeComment(request: Prayer, comment: PrayerComment) {
    const accepted = await confirm({
      title: "Remove this comment?",
      message: "This comment will be permanently removed from the public prayer request.",
      confirmLabel: "Remove comment",
      danger: true,
    });
    if (!accepted) return;

    try {
      const response = await fetch("/api/prayers/comments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: comment.id }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(apiErrorMessage(data, "Could not remove comment."));
      }
      setRequests((current) =>
        current.map((item) =>
          item.id === request.id
            ? { ...item, comments: item.comments.filter((entry) => entry.id !== comment.id) }
            : item,
        ),
      );
      setNotice("Comment removed.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not remove comment.");
    }
  }

  return (
    <main className="min-h-screen bg-[#faf9f6] text-stone-900">
      <FeedbackToast message={error} kind="error" onDismiss={() => setError("")} />
      <FeedbackToast message={notice} kind="success" onDismiss={() => setNotice("")} />
      {dialog}
      <header className="sticky top-0 z-40 border-b border-stone-200 bg-white">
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
              ? "Signed-in members and website visitors can submit requests. Visitor requests may be anonymous; requests are visible only to the prayer team."
              : "Share what you would like prayer for. Private requests are visible to church officials; public requests appear on the homepage."}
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
              Public requests appear on the church homepage immediately. Your name is never
              published.
            </span>
          </label>
          <fieldset className="mt-4 rounded-xl border border-stone-200 p-4">
            <legend className="px-1 text-sm font-medium">Sharing preference</legend>
            <div className="space-y-3">
              <label className="flex items-start gap-3 text-sm">
                <input
                  type="radio"
                  name="member-prayer-visibility"
                  checked={visibility === "private"}
                  onChange={() => setVisibility("private")}
                  className="mt-1 accent-[#27377f]"
                />
                <span>
                  <span className="block font-medium">Private</span>
                  <span className="text-xs text-stone-500">
                    Only you and church officials can see it.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-3 text-sm">
                <input
                  type="radio"
                  name="member-prayer-visibility"
                  checked={visibility === "public"}
                  onChange={() => setVisibility("public")}
                  className="mt-1 accent-[#27377f]"
                />
                <span>
                  <span className="block font-medium">Public</span>
                  <span className="text-xs text-stone-500">
                    The request text appears publicly right away. Your name is not shown.
                  </span>
                </span>
              </label>
            </div>
          </fieldset>
          <div className="mt-4 flex justify-end">
            <button
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
            >
              <svg
                aria-hidden="true"
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path d="M12 21s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.6-7 10-7 10Z" />
                <path d="M12 10v6m-3-3h6" />
              </svg>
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
                  : "Only your public requests appear here. Private requests are visible to church officials only."}
              </p>
            </div>
          </div>
          <div className="mb-4 grid gap-3 sm:grid-cols-[auto_minmax(16rem,1fr)] sm:items-center">
            <div className="inline-flex w-fit rounded-xl border border-stone-200 bg-white p-1">
              <button
                type="button"
                aria-pressed={bucket === "active"}
                onClick={() => {
                  setPage(1);
                  setBucket("active");
                }}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${bucket === "active" ? "bg-[#27377f] text-white" : "text-stone-600 hover:bg-stone-50"}`}
              >
                <svg
                  aria-hidden="true"
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="m8 12 2.5 2.5L16 9" />
                </svg>
                Active
              </button>
              <button
                type="button"
                aria-pressed={bucket === "answered"}
                onClick={() => {
                  setPage(1);
                  setBucket("answered");
                }}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${bucket === "answered" ? "bg-[#27377f] text-white" : "text-stone-600 hover:bg-stone-50"}`}
              >
                <svg
                  aria-hidden="true"
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path d="M4 12a8 8 0 1 0 2.3-5.7L4 8.5" />
                  <path d="M4 4v4.5h4.5m3.5-.5v4l3 2" />
                </svg>
                Answered
              </button>
            </div>
            <label className="block">
              <span className="sr-only">Search prayer requests</span>
              <input
                type="search"
                value={search}
                onChange={(event) => {
                  setPage(1);
                  setSearch(event.target.value);
                }}
                placeholder="Search names or prayer text..."
                className="w-full rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-[#27377f]"
              />
            </label>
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
                  ? bucket === "answered"
                    ? "Answered requests will appear here."
                    : "New and praying requests will appear here."
                  : "If something is on your heart, you can share it above."}
              </p>
            </div>
          ) : (
            <>
              <div className="space-y-3">
                {requests.map((request) => (
                  <article
                    key={request.id}
                    className="rounded-2xl border border-stone-200 bg-white p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        {staff && permissions.create && (
                          <span className="mb-2 inline-flex rounded-full bg-stone-100 px-2.5 py-1 text-xs font-medium text-stone-600">
                            {request.visibility === "public" ? "Public" : "Private"}
                          </span>
                        )}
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
                    {staff && request.visibility === "public" && request.comments.length > 0 && (
                      <div className="mt-4 space-y-2 border-l-2 border-[#cbd5ee] pl-3">
                        {request.comments.map((comment) => (
                          <div
                            key={comment.id}
                            className="rounded-xl bg-stone-50 px-3 py-2.5 sm:flex sm:items-start sm:justify-between sm:gap-4"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-stone-800">
                                {comment.displayName || "Anonymous"}
                                <span className="ml-2 font-normal text-stone-500">
                                  {new Date(comment.createdAt).toLocaleString([], {
                                    dateStyle: "medium",
                                    timeStyle: "short",
                                  })}
                                </span>
                              </p>
                              <p className="mt-1 whitespace-pre-wrap text-sm leading-5 text-stone-700">
                                {comment.message}
                              </p>
                            </div>
                            {staff && permissions.delete && (
                              <button
                                type="button"
                                onClick={() => void removeComment(request, comment)}
                                className="mt-2 shrink-0 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 sm:mt-0"
                              >
                                Remove comment
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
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
                    {role === "admin" && permissions.delete && (
                      <button
                        type="button"
                        onClick={() => void moveToRecycleBin(request)}
                        className="mt-4 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        Move to recycle bin
                      </button>
                    )}
                  </article>
                ))}
              </div>
              <Pagination
                currentPage={page}
                totalItems={totalItems}
                onPageChange={(nextPage) => setPage(nextPage)}
                itemLabel="requests"
              />
            </>
          )}
        </section>
      </div>
    </main>
  );
}
