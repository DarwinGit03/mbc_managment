"use client";

import Link from "next/link";
import Image from "next/image";
import { BrandLogo } from "@/app/components/brand-logo";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  EVENT_STATUSES,
  EVENT_STATUS_TRANSITIONS,
  type EventStatus,
  type Role,
} from "@/lib/domain";
import { Pagination, TABLE_PAGE_SIZE } from "../components/pagination";
import { FeedbackToast, useConfirmDialog } from "../components/feedback";
import { apiErrorMessage } from "@/lib/client/api-error";
import { LogoutButton } from "../dashboard/logout-button";

type EventItem = {
  id: number;
  title: string;
  description: string | null;
  startsAt: string;
  endsAt: string | null;
  location: string | null;
  registrationUrl: string | null;
  status: EventStatus;
  isPublic: boolean;
  imageUrl: string | null;
};
type EventForm = {
  title: string;
  description: string;
  startsAt: string;
  endsAt: string;
  location: string;
  registrationUrl: string;
  status: EventStatus;
  isPublic: boolean;
};
const blank: EventForm = {
  title: "",
  description: "",
  startsAt: "",
  endsAt: "",
  location: "",
  registrationUrl: "",
  status: "draft",
  isPublic: false,
};
const badge: Record<EventStatus, string> = {
  draft: "bg-stone-100 text-stone-700",
  upcoming: "bg-sky-50 text-sky-800",
  ongoing: "bg-emerald-50 text-emerald-800",
  completed: "bg-indigo-50 text-indigo-800",
  cancelled: "bg-red-50 text-red-700",
};
const localInput = (value: string) => {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export function EventsWorkspace({
  displayName,
  role,
  readOnly = false,
}: {
  displayName: string;
  role: Role;
  readOnly?: boolean;
}) {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const confirmation = useConfirmDialog();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<EventItem | null>(null);
  const [form, setForm] = useState<EventForm>(blank);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const currentPage = Math.min(page, Math.max(1, Math.ceil(events.length / TABLE_PAGE_SIZE)));
  const pageEvents = events.slice(
    (currentPage - 1) * TABLE_PAGE_SIZE,
    currentPage * TABLE_PAGE_SIZE,
  );

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (statusFilter) params.set("status", statusFilter);
    try {
      const response = await fetch(`/api/events?${params}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not load events."));
      setEvents(data.events);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load events.");
    } finally {
      setLoading(false);
    }
  }, [query, statusFilter]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadEvents();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadEvents]);

  function openForm(event?: EventItem) {
    setEditing(event ?? null);
    setImageFile(null);
    setRemoveImage(false);
    setError("");
    setFormOpen(true);
    setForm(
      event
        ? {
            title: event.title,
            description: event.description ?? "",
            startsAt: localInput(event.startsAt),
            endsAt: event.endsAt ? localInput(event.endsAt) : "",
            location: event.location ?? "",
            registrationUrl: event.registrationUrl ?? "",
            status: event.status,
            isPublic: event.isPublic,
          }
        : blank,
    );
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const payload = {
      ...form,
      startsAt: new Date(form.startsAt).toISOString(),
      endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null,
    };
    try {
      const response = await fetch(editing ? `/api/events/${editing.id}` : "/api/events", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not save event."));
      let imageMessage = "";
      const savedEventId = editing?.id ?? data.event.id;
      if (imageFile) {
        const imageData = new FormData();
        imageData.set("image", imageFile);
        const imageResponse = await fetch(`/api/events/${savedEventId}/image`, {
          method: "POST",
          body: imageData,
        });
        const imageResult = await imageResponse.json();
        if (!imageResponse.ok) {
          imageMessage = ` Event saved, but the poster could not be uploaded: ${apiErrorMessage(imageResult, "Upload failed.")}`;
        }
      } else if (removeImage && editing?.imageUrl) {
        const imageResponse = await fetch(`/api/events/${savedEventId}/image`, {
          method: "DELETE",
        });
        if (!imageResponse.ok) imageMessage = " Event saved, but the poster could not be removed.";
      }
      setFormOpen(false);
      setEditing(null);
      setImageFile(null);
      setRemoveImage(false);
      setNotice(
        `${editing ? "Event updated successfully." : "Event created successfully."}${imageMessage}`,
      );
      await loadEvents();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save event.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(event: EventItem) {
    if (
      !(await confirmation.confirm({
        title: "Delete this event?",
        message: `Delete “${event.title}”? This permanently removes the event and its invitation records.`,
        confirmLabel: "Delete event",
        danger: true,
      }))
    )
      return;
    try {
      const response = await fetch(`/api/events/${event.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Could not delete event.");
      await loadEvents();
      setNotice("Event deleted successfully.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete event.");
    }
  }

  return (
    <main className="min-h-screen bg-[#faf9f6] text-stone-900">
      <FeedbackToast message={error} kind="error" onDismiss={() => setError("")} />
      <FeedbackToast message={notice} kind="success" onDismiss={() => setNotice("")} />
      {confirmation.dialog}
      <header className="sticky top-0 z-40 border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4 sm:px-10">
          <Link className="flex items-center gap-3" href="/dashboard">
            <BrandLogo />
            <span>
              <span className="block text-sm font-semibold">MBC Management</span>
              <span className="block text-xs text-stone-500">Event planning</span>
            </span>
          </Link>
          <div className="flex items-center gap-4">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium">{displayName}</p>
              <p className="text-xs capitalize text-stone-500">{role}</p>
            </div>
            <LogoutButton />
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-6 py-9 sm:px-10 sm:py-12">
        <Link href="/dashboard" className="text-sm text-emerald-800 hover:underline">
          ← Workspace
        </Link>
        <div className="mt-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-800">
              Gatherings
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">
              {readOnly ? "Church events" : "Events"}
            </h1>
            <p className="mt-2 text-sm text-stone-500">
              {readOnly
                ? "View upcoming events and gatherings."
                : "Plan dates, locations, and event progress."}
            </p>
          </div>
          {!readOnly && (
            <button
              onClick={() => openForm()}
              className="rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-800"
            >
              + Create event
            </button>
          )}
        </div>
        <section className="mt-8 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              aria-label="Search events"
              value={query}
              onChange={(e) => {
                setPage(1);
                setQuery(e.target.value);
              }}
              placeholder="Search title, description, or location…"
              className="flex-1 rounded-xl border border-stone-200 px-4 py-2.5 text-sm outline-none focus:border-emerald-700"
            />
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => {
                setPage(1);
                setStatusFilter(e.target.value);
              }}
              className="rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm sm:w-44"
            >
              <option value="">All statuses</option>
              {EVENT_STATUSES.filter(
                (s) => !readOnly || ["upcoming", "ongoing", "completed"].includes(s),
              ).map((s) => (
                <option key={s} value={s}>
                  {s[0].toUpperCase() + s.slice(1)}
                </option>
              ))}
            </select>
          </div>
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {loading ? (
              <p className="py-12 text-center text-sm text-stone-500 md:col-span-2">
                Loading events…
              </p>
            ) : events.length === 0 ? (
              <div className="py-12 text-center md:col-span-2">
                <p className="font-medium">No events found</p>
                <p className="mt-1 text-sm text-stone-500">
                  Create an event or adjust your search.
                </p>
              </div>
            ) : (
              pageEvents.map((event) => (
                <article key={event.id} className="rounded-xl border border-stone-200 p-5">
                  {event.imageUrl && (
                    <div className="mb-4 rounded-lg bg-stone-50 p-2">
                      <Image
                        src={event.imageUrl}
                        alt={`${event.title} event poster`}
                        width={1280}
                        height={900}
                        sizes="(max-width: 768px) 100vw, 50vw"
                        className="mx-auto h-auto max-h-80 w-auto max-w-full object-contain"
                      />
                      <div className="mt-2 flex flex-wrap gap-4 text-sm font-medium text-emerald-800">
                        <a
                          href={event.imageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:underline"
                        >
                          View full poster
                        </a>
                        <a href={event.imageUrl} download className="hover:underline">
                          Download poster
                        </a>
                      </div>
                    </div>
                  )}
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-semibold">{event.title}</h2>
                      <p className="mt-1 text-sm text-stone-500">
                        {new Date(event.startsAt).toLocaleString([], {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                        {event.endsAt && (
                          <>
                            {" "}
                            – {new Date(event.endsAt).toLocaleString([], { timeStyle: "short" })}
                          </>
                        )}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium capitalize ${badge[event.status]}`}
                    >
                      {event.status}
                    </span>
                  </div>
                  {event.location && (
                    <p className="mt-3 text-sm text-emerald-800">⌖ {event.location}</p>
                  )}
                  {event.registrationUrl && (
                    <a
                      href={event.registrationUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 inline-flex rounded-lg bg-emerald-900 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
                    >
                      Register for this event
                    </a>
                  )}
                  {event.description && (
                    <p className="mt-3 line-clamp-2 text-sm leading-6 text-stone-500">
                      {event.description}
                    </p>
                  )}
                  {!readOnly && (
                    <div className="mt-4 flex items-center gap-2 border-t border-stone-100 pt-3">
                      <button
                        onClick={() => openForm(event)}
                        className="text-sm font-medium text-emerald-800 hover:underline"
                      >
                        Edit
                      </button>
                      {role === "admin" && (
                        <button
                          onClick={() => void remove(event)}
                          className="text-sm text-red-700 hover:underline"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  )}
                </article>
              ))
            )}
          </div>
          <Pagination
            currentPage={currentPage}
            totalItems={events.length}
            onPageChange={setPage}
            itemLabel="events"
          />
        </section>
      </div>
      {formOpen && (
        <div
          className="fixed inset-0 z-20 grid place-items-center bg-stone-950/40 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) setFormOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="event-form-title"
            className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
          >
            <div className="flex items-start justify-between">
              <div>
                <h2 id="event-form-title" className="text-xl font-semibold">
                  {editing ? "Edit event" : "Create an event"}
                </h2>
                <p className="mt-1 text-sm text-stone-500">
                  Set the schedule and choose a valid event stage.
                </p>
              </div>
              <button
                aria-label="Close"
                onClick={() => setFormOpen(false)}
                className="text-xl text-stone-400"
              >
                ×
              </button>
            </div>
            <form onSubmit={save} className="mt-5 space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium">Title *</span>
                <input
                  required
                  maxLength={160}
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm"
                />
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1.5 block text-sm font-medium">Starts *</span>
                  <input
                    required
                    type="datetime-local"
                    value={form.startsAt}
                    onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
                    className="w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-medium">Ends</span>
                  <input
                    type="datetime-local"
                    value={form.endsAt}
                    onChange={(e) => setForm({ ...form, endsAt: e.target.value })}
                    className="w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm"
                  />
                </label>
              </div>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium">Location</span>
                <input
                  maxLength={200}
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  className="w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium">Registration link</span>
                <input
                  type="url"
                  maxLength={2048}
                  value={form.registrationUrl}
                  onChange={(event) => setForm({ ...form, registrationUrl: event.target.value })}
                  placeholder="https://..."
                  className="w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm"
                />
                <span className="mt-1 block text-xs text-stone-500">
                  Optional. Visitors can open this link from the public event card.
                </span>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium">Description</span>
                <textarea
                  rows={3}
                  maxLength={5000}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full resize-y rounded-xl border border-stone-200 px-3 py-2.5 text-sm"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium">Event poster (optional)</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => {
                    setImageFile(event.target.files?.[0] ?? null);
                    setRemoveImage(false);
                  }}
                  className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-[#eef3fa] file:px-3 file:py-2"
                />
                <span className="mt-1 block text-xs text-stone-500">
                  JPEG, PNG, or WebP; maximum 5 MB. The full poster is preserved and can be
                  downloaded.
                </span>
                {editing?.imageUrl && !removeImage && !imageFile && (
                  <div className="mt-3 flex items-center gap-3">
                    <Image
                      src={editing.imageUrl}
                      alt="Current event poster"
                      width={224}
                      height={126}
                      className="h-20 w-auto max-w-40 rounded-lg object-contain"
                    />
                    <button
                      type="button"
                      onClick={() => setRemoveImage(true)}
                      className="text-sm font-medium text-red-700 hover:underline"
                    >
                      Remove poster
                    </button>
                  </div>
                )}
                {removeImage && (
                  <p className="mt-2 text-xs text-amber-700">
                    Current poster will be removed when you save.
                  </p>
                )}
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium">Status</span>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as EventStatus })}
                  className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm"
                >
                  {(editing
                    ? [editing.status, ...EVENT_STATUS_TRANSITIONS[editing.status]]
                    : (["draft", "upcoming"] as EventStatus[])
                  ).map((s) => (
                    <option key={s} value={s}>
                      {s[0].toUpperCase() + s.slice(1)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-start gap-3 rounded-xl border border-stone-200 p-3">
                <input
                  type="checkbox"
                  checked={form.isPublic}
                  onChange={(e) => setForm({ ...form, isPublic: e.target.checked })}
                  className="mt-1 size-4 accent-[#27377f]"
                />
                <span>
                  <span className="block text-sm font-medium">Show on public homepage</span>
                  <span className="mt-1 block text-xs text-stone-500">
                    Visitors can see the event title, date, description, and location.
                  </span>
                </span>
              </label>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-xl border border-stone-200 px-4 py-2.5 text-sm"
                >
                  Cancel
                </button>
                <button
                  disabled={saving}
                  className="rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
                >
                  {saving ? "Saving…" : editing ? "Save changes" : "Create event"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
