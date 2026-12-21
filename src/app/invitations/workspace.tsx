"use client";

import Link from "next/link";
import { BrandLogo } from "@/app/components/brand-logo";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  INVITE_STATUSES,
  INVITE_STATUS_TRANSITIONS,
  type EventStatus,
  type InviteStatus,
  type Role,
} from "@/lib/domain";
import { LogoutButton } from "@/app/dashboard/logout-button";
import { Pagination, TABLE_PAGE_SIZE } from "../components/pagination";
import { FeedbackToast, useConfirmDialog } from "../components/feedback";
import { apiErrorMessage } from "@/lib/client/api-error";
import type { ModuleActionAccess } from "@/lib/server/module-access";
import { uppercaseText, emailValidationMessage } from "@/lib/text-format";

type EventOption = { id: number; title: string; startsAt: string; status: EventStatus };
type Invitation = {
  id: number;
  eventId: number;
  eventTitle: string;
  guestName: string;
  guestEmail: string | null;
  status: InviteStatus;
  createdAt: string;
};
const inviteStyle: Record<InviteStatus, string> = {
  pending: "bg-amber-50 text-amber-800",
  accepted: "bg-emerald-50 text-emerald-800",
  declined: "bg-stone-100 text-stone-600",
  attended: "bg-indigo-50 text-indigo-800",
};

export function InvitationsWorkspace({
  displayName,
  role,
  permissions,
}: {
  displayName: string;
  role: Role;
  permissions: ModuleActionAccess;
}) {
  const [events, setEvents] = useState<EventOption[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [eventId, setEventId] = useState("");
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestEmailError, setGuestEmailError] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [rsvpLink, setRsvpLink] = useState("");
  const confirmation = useConfirmDialog();
  const currentPage = Math.min(page, Math.max(1, Math.ceil(invitations.length / TABLE_PAGE_SIZE)));
  const pageInvitations = invitations.slice(
    (currentPage - 1) * TABLE_PAGE_SIZE,
    currentPage * TABLE_PAGE_SIZE,
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (statusFilter) params.set("status", statusFilter);
    try {
      const [eventResponse, inviteResponse] = await Promise.all([
        fetch("/api/events", { cache: "no-store" }),
        fetch(`/api/invitations?${params}`, { cache: "no-store" }),
      ]);
      const [eventData, inviteData] = await Promise.all([
        eventResponse.json(),
        inviteResponse.json(),
      ]);
      if (!eventResponse.ok) throw new Error(apiErrorMessage(eventData, "Could not load events."));
      if (!inviteResponse.ok)
        throw new Error(apiErrorMessage(inviteData, "Could not load invitations."));
      setEvents(
        eventData.events.filter(
          (event: EventOption) => event.status === "upcoming" || event.status === "ongoing",
        ),
      );
      setInvitations(inviteData.invitations);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load invitations.");
    } finally {
      setLoading(false);
    }
  }, [query, statusFilter]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const invalidEmail = emailValidationMessage(guestEmail);
    if (invalidEmail) {
      setGuestEmailError(invalidEmail);
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId: Number(eventId), guestName, guestEmail }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not record invitation."));
      setGuestName("");
      setGuestEmail("");
      setRsvpLink(`${window.location.origin}${data.invitation.rsvpPath}`);
      setNotice(
        `Invitation for ${data.invitation.guestName} was recorded. Copy and share the RSVP link.`,
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not record invitation.");
    } finally {
      setSaving(false);
    }
  }

  async function update(invite: Invitation, status: InviteStatus) {
    setError("");
    try {
      const response = await fetch(`/api/invitations/${invite.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not update invitation."));
      setInvitations((items) =>
        items.map((item) => (item.id === invite.id ? data.invitation : item)),
      );
      setNotice(`Invitation status updated to ${status}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update invitation.");
    }
  }

  async function createLink(invite: Invitation) {
    setError("");
    try {
      const response = await fetch(`/api/invitations/${invite.id}/link`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not create RSVP link."));
      setRsvpLink(`${window.location.origin}${data.rsvpPath}`);
      setNotice(
        `A new RSVP link was generated for ${invite.guestName}. Its previous link no longer works.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create RSVP link.");
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(rsvpLink);
      setNotice("RSVP link copied. Share it privately with the guest.");
    } catch {
      setError("Copy failed. Select and copy the RSVP link shown above.");
    }
  }

  async function remove(invite: Invitation) {
    if (
      !(await confirmation.confirm({
        title: "Remove this invitation?",
        message: `Remove ${invite.guestName}'s invitation for ${invite.eventTitle}? This permanently deletes the invitation record.`,
        confirmLabel: "Remove invitation",
        danger: true,
      }))
    )
      return;
    try {
      const response = await fetch(`/api/invitations/${invite.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Could not remove invitation.");
      await load();
      setNotice("Invitation removed successfully.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not remove invitation.");
    }
  }

  return (
    <main className="min-h-screen bg-[#faf9f6] text-stone-900">
      <FeedbackToast message={error} kind="error" onDismiss={() => setError("")} />
      <FeedbackToast message={notice} kind="success" onDismiss={() => setNotice("")} />
      {confirmation.dialog}
      <header className="sticky top-0 z-40 border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4 sm:px-10">
          <Link href="/dashboard" className="flex items-center gap-3">
            <BrandLogo />
            <span>
              <span className="block text-sm font-semibold">MBC Management</span>
              <span className="block text-xs text-stone-500">Guest invitations</span>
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
      <div className="mx-auto max-w-7xl px-6 py-9 sm:px-10">
        <Link href="/dashboard" className="text-sm text-emerald-800 hover:underline">
          ← Workspace
        </Link>
        <div className="mt-7">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-800">
            Welcome guests
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Non-member invitations</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-500">
            Record guests invited to upcoming events and keep track of their reply and attendance.
          </p>
        </div>
        {rsvpLink && (
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-white p-3">
            <a
              className="min-w-0 flex-1 truncate text-sm text-emerald-800 underline"
              href={rsvpLink}
              target="_blank"
              rel="noreferrer"
            >
              {rsvpLink}
            </a>
            <button
              onClick={() => void copyLink()}
              className="rounded-lg bg-emerald-900 px-3 py-2 text-xs font-medium text-white"
            >
              Copy RSVP link
            </button>
          </div>
        )}
        <div className="mt-7 grid items-start gap-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(300px,0.8fr)]">
          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                aria-label="Search invitations"
                value={query}
                onChange={(e) => {
                  setPage(1);
                  setQuery(e.target.value);
                }}
                placeholder="Search guest, email, or event…"
                className="flex-1 rounded-xl border border-stone-200 px-4 py-2.5 text-sm"
              />
              <select
                aria-label="Filter invitations by response"
                value={statusFilter}
                onChange={(e) => {
                  setPage(1);
                  setStatusFilter(e.target.value);
                }}
                className="rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm sm:w-44"
              >
                <option value="">All responses</option>
                {INVITE_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status[0].toUpperCase() + status.slice(1)}
                  </option>
                ))}
              </select>
            </div>
            <div className="mt-5 space-y-3">
              {loading ? (
                <p className="py-12 text-center text-sm text-stone-500">Loading invitations…</p>
              ) : invitations.length === 0 ? (
                <div className="py-12 text-center">
                  <p className="font-medium">No invitations found</p>
                  <p className="mt-1 text-sm text-stone-500">
                    Add a non-member guest or adjust your filters.
                  </p>
                </div>
              ) : (
                pageInvitations.map((invite) => (
                  <article key={invite.id} className="rounded-xl border border-stone-200 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="font-semibold">{invite.guestName}</h2>
                        <p className="mt-1 text-sm text-emerald-800">{invite.eventTitle}</p>
                        <p className="mt-1 text-xs text-stone-500">
                          {invite.guestEmail ?? "No email provided"} · Added{" "}
                          {new Date(invite.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${inviteStyle[invite.status]}`}
                      >
                        {invite.status}
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-3">
                      {!permissions.update ? (
                        <span className="text-xs text-stone-500">Response: {invite.status}</span>
                      ) : (
                        <label className="flex items-center gap-2 text-xs text-stone-500">
                          Response
                          <select
                            value={invite.status}
                            onChange={(e) => void update(invite, e.target.value as InviteStatus)}
                            className="rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-xs"
                          >
                            {[invite.status, ...INVITE_STATUS_TRANSITIONS[invite.status]].map(
                              (status) => (
                                <option key={status} value={status}>
                                  {status[0].toUpperCase() + status.slice(1)}
                                </option>
                              ),
                            )}
                          </select>
                        </label>
                      )}
                      <div className="flex items-center gap-3">
                        {permissions.update && (
                          <button
                            onClick={() => void createLink(invite)}
                            className="text-xs text-emerald-800 hover:underline"
                          >
                            Generate new RSVP link
                          </button>
                        )}
                        {role === "admin" && permissions.delete && (
                          <button
                            onClick={() => void remove(invite)}
                            className="text-xs text-red-700 hover:underline"
                          >
                            Remove record
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                ))
              )}
            </div>
            <Pagination
              currentPage={currentPage}
              totalItems={invitations.length}
              onPageChange={setPage}
              itemLabel="invitations"
            />
          </section>
          {permissions.create && (
            <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <h2 className="font-semibold">Invite a non-member</h2>
              <p className="mt-1 text-sm text-stone-500">
                Create a guest RSVP link without requiring a member account.
              </p>
              <form onSubmit={create} className="mt-5 space-y-4">
                <label className="block">
                  <span className="mb-1.5 block text-sm font-medium">Event *</span>
                  <select
                    required
                    value={eventId}
                    onChange={(e) => setEventId(e.target.value)}
                    className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm"
                  >
                    <option value="">Choose an upcoming event</option>
                    {events.map((event) => (
                      <option key={event.id} value={event.id}>
                        {event.title} · {new Date(event.startsAt).toLocaleDateString()}
                      </option>
                    ))}
                  </select>
                  {events.length === 0 && (
                    <span className="mt-1 block text-xs text-stone-400">
                      Publish an event as Upcoming before inviting guests.
                    </span>
                  )}
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-medium">Guest name *</span>
                  <input
                    required
                    maxLength={160}
                    value={guestName}
                    onChange={(e) => setGuestName(uppercaseText(e.target.value))}
                    onBlur={(e) => setGuestName(uppercaseText(e.target.value))}
                    className="w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-medium">
                    Email address <span className="font-normal text-stone-400">(optional)</span>
                  </span>
                  <input
                    type="email"
                    value={guestEmail}
                    aria-invalid={Boolean(guestEmailError)}
                    aria-describedby={guestEmailError ? "guest-email-error" : undefined}
                    onChange={(e) => {
                      setGuestEmail(e.target.value);
                      setGuestEmailError(emailValidationMessage(e.target.value));
                    }}
                    className="w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm"
                  />
                  {guestEmailError && (
                    <span
                      className="mt-1 block text-xs text-red-700"
                      id="guest-email-error"
                      role="alert"
                    >
                      {guestEmailError}
                    </span>
                  )}
                </label>
                <p className="rounded-xl bg-stone-50 p-3 text-xs leading-5 text-stone-500">
                  A private RSVP link is generated for the guest. The app does not email it
                  automatically; copy the link after creating the invitation and share it yourself.
                </p>
                <button
                  disabled={saving || !events.length}
                  className="w-full rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
                >
                  {saving ? "Creating…" : "Create invitation link"}
                </button>
              </form>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
