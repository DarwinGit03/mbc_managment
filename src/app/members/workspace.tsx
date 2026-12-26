"use client";

import Link from "next/link";
import { PhotoPreview } from "@/app/components/photo-preview";
import { TableAction } from "@/app/components/table-action";
import { BrandLogo } from "@/app/components/brand-logo";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { MEMBER_STATUSES, type MemberStatus, type Role } from "@/lib/domain";
import { apiErrorMessage } from "@/lib/client/api-error";
import type { ModuleActionAccess } from "@/lib/server/module-access";
import { Pagination, TABLE_PAGE_SIZE } from "../components/pagination";
import { FeedbackToast, useConfirmDialog } from "../components/feedback";
import { LogoutButton } from "../dashboard/logout-button";

type MemberItem = {
  id: number;
  firstName: string;
  lastName: string;
  preferredName: string | null;
  email: string | null;
  phone: string | null;
  profileImageUrl: string | null;
  status: MemberStatus;
  createdAt: string;
  savedDate: string | null;
  createdByName: string | null;
};

const statusStyle: Record<MemberStatus, string> = {
  active: "bg-emerald-50 text-emerald-800",
  inactive: "bg-stone-100 text-stone-600",
  abroad: "bg-sky-50 text-sky-800",
  other: "bg-amber-50 text-amber-800",
};

export function MemberWorkspace({
  displayName,
  role,
  permissions,
}: {
  displayName: string;
  role: Role;
  permissions: ModuleActionAccess;
}) {
  const [members, setMembers] = useState<MemberItem[]>([]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showImport, setShowImport] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [syncingGoogleSheets, setSyncingGoogleSheets] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const [mergeSource, setMergeSource] = useState<MemberItem | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [mergeSearch, setMergeSearch] = useState("");
  const [merging, setMerging] = useState(false);
  const confirmation = useConfirmDialog();
  const currentPage = Math.min(page, Math.max(1, Math.ceil(members.length / TABLE_PAGE_SIZE)));
  const pageMembers = members.slice(
    (currentPage - 1) * TABLE_PAGE_SIZE,
    currentPage * TABLE_PAGE_SIZE,
  );

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (statusFilter) params.set("status", statusFilter);
    try {
      const response = await fetch(`/api/members?${params}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not load members."));
      setMembers(data.members);
      setTruncated(Boolean(data.truncated));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load members.");
    } finally {
      setLoading(false);
    }
  }, [query, statusFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadMembers();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadMembers]);

  async function deleteMember(member: MemberItem) {
    if (
      !(await confirmation.confirm({
        title: "Move member to the recycle bin?",
        message: `Move ${member.firstName} ${member.lastName} to the recycle bin? An admin can restore this record for 30 days.`,
        confirmLabel: "Move to recycle bin",
        danger: true,
      }))
    )
      return;
    setError("");
    try {
      const response = await fetch(`/api/members/${member.id}`, { method: "DELETE" });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(apiErrorMessage(data, "Could not delete member."));
      }
      await loadMembers();
      setNotice(`${member.firstName} ${member.lastName} moved to the recycle bin.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete person.");
    }
  }

  async function mergeMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mergeSource || !mergeTargetId) return;
    const target = members.find((member) => member.id === Number(mergeTargetId));
    if (!target) {
      setError("Choose a member record to keep.");
      return;
    }
    if (
      !(await confirmation.confirm({
        title: "Merge member records?",
        message: `Keep ${target.firstName} ${target.lastName} and move ${mergeSource.firstName} ${mergeSource.lastName}'s event registrations, attendance, ministry links, follow-ups, and invite history to that record. The duplicate member record will then be deleted.`,
        confirmLabel: "Merge records",
        danger: true,
      }))
    ) {
      return;
    }
    setMerging(true);
    setError("");
    try {
      const response = await fetch(`/api/members/${mergeSource.id}/merge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mergeIntoId: target.id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not merge member records."));
      setMergeSource(null);
      setMergeTargetId("");
      setMergeSearch("");
      setPage(1);
      setNotice(
        `${mergeSource.firstName} ${mergeSource.lastName} was merged into ${target.firstName} ${target.lastName}; the duplicate record is in the recycle bin.`,
      );
      await loadMembers();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not merge member records.");
    } finally {
      setMerging(false);
    }
  }

  function downloadTemplate() {
    const content = [
      "First name,Last name,Email,Contact number,Birthday,Address,Status",
      "JANE,DOE,jane@example.com,09123456789,2000-01-15,Manila,active",
    ].join("\r\n");
    const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "member-enrollment-template.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function importMembers(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!importFile) {
      setError("Choose an Excel or CSV file to upload.");
      return;
    }
    setImporting(true);
    setError("");
    try {
      const formData = new FormData();
      formData.set("file", importFile);
      const response = await fetch("/api/members/import", { method: "POST", body: formData });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not import members."));
      setShowImport(false);
      setImportFile(null);
      setPage(1);
      setNotice(`${data.imported} members were enrolled successfully.`);
      await loadMembers();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not import members.");
    } finally {
      setImporting(false);
    }
  }

  async function syncGoogleSheets() {
    if (
      !(await confirmation.confirm({
        title: "Sync member records from Google Sheets?",
        message:
          "Member rows will update or add member profiles. Invite rows are left for the Invite Registration sync. Blank cells keep saved member details unchanged.",
        confirmLabel: "Sync members",
      }))
    ) {
      return;
    }
    setSyncingGoogleSheets(true);
    setError("");
    try {
      const response = await fetch("/api/members/sync-google-sheets", { method: "POST" });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(apiErrorMessage(data, "Could not sync member Google Sheets."));
      }
      setShowImport(false);
      setPage(1);
      setNotice(
        `Sync complete: ${data.imported} added, ${data.updated} updated, ${data.skipped} unchanged skipped.`,
      );
      await loadMembers();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sync member Google Sheets.");
    } finally {
      setSyncingGoogleSheets(false);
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
              <span className="block text-xs text-stone-500">Member directory</span>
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
              Members
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Members</h1>
            <p className="mt-2 text-sm text-stone-500">
              Open a member profile to review or update their details.
            </p>
          </div>
          {permissions.create && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowImport(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-900 hover:bg-emerald-50"
              >
                <svg
                  aria-hidden="true"
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path d="M12 16V4m-4 4 4-4 4 4M4 14v5h16v-5" />
                </svg>
                Upload member list
              </button>
              <Link
                href="/members/new"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-800"
              >
                <svg
                  aria-hidden="true"
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path d="M12 5v14m-7-7h14" />
                  <circle cx="12" cy="12" r="9" />
                </svg>
                Add member
              </Link>
            </div>
          )}
        </div>
        <section className="mt-8 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row">
            <label className="flex-1">
              <span className="sr-only">Search members</span>
              <input
                value={query}
                onChange={(event) => {
                  setPage(1);
                  setQuery(event.target.value);
                }}
                placeholder="Search name or email…"
                className="w-full rounded-xl border border-stone-200 px-4 py-2.5 text-sm outline-none focus:border-emerald-700"
              />
            </label>
            <label>
              <span className="sr-only">Filter by status</span>
              <select
                value={statusFilter}
                onChange={(event) => {
                  setPage(1);
                  setStatusFilter(event.target.value);
                }}
                className="w-full rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm sm:w-44"
              >
                <option value="">All Statuses</option>
                {MEMBER_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status[0].toUpperCase() + status.slice(1)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="mt-4 flex">
            <span className="rounded-full bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-900">
              {members.filter((member) => member.status === "active").length} active members
            </span>
          </div>
          <div className="mt-5 overflow-x-auto">
            {truncated && (
              <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
                Showing the first 500 matching records. Search by name or email to narrow the list.
              </p>
            )}
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-stone-100 text-xs uppercase tracking-wide text-stone-400">
                  <th className="px-3 py-3 font-medium">Name</th>
                  <th className="px-3 py-3 font-medium">Contact</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="sticky right-0 bg-stone-50 px-3 py-3 text-right font-medium">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-12 text-center text-stone-500">
                      Loading members…
                    </td>
                  </tr>
                ) : members.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-12 text-center">
                      <p className="font-medium">No members found</p>
                      <p className="mt-1 text-stone-500">
                        Add a member or adjust your search filters.
                      </p>
                    </td>
                  </tr>
                ) : (
                  pageMembers.map((member) => (
                    <tr key={member.id} className="border-b border-stone-50 last:border-0">
                      <td className="px-3 py-4">
                        <div className="flex items-center gap-3">
                          {member.profileImageUrl ? (
                            <PhotoPreview
                              alt={`${member.firstName} ${member.lastName} profile photo`}
                              size={40}
                              src={member.profileImageUrl}
                            />
                          ) : (
                            <span
                              aria-hidden="true"
                              className="grid size-10 shrink-0 place-items-center rounded-full bg-stone-100 text-sm font-semibold text-stone-500"
                            >
                              {member.firstName.slice(0, 1)}
                            </span>
                          )}
                          <div>
                            <p className="font-medium">
                              {member.firstName} {member.lastName}
                            </p>
                            <p className="mt-0.5 text-xs text-stone-400">
                              Date saved{" "}
                              {member.savedDate
                                ? new Date(`${member.savedDate}T00:00:00`).toLocaleDateString()
                                : "Not recorded"}{" "}
                              · Added by {member.createdByName ?? "Not recorded"}
                            </p>
                            {permissions.update && (
                              <Link
                                className="mt-1 inline-block text-xs font-medium text-emerald-800 hover:underline"
                                href={`/members/${member.id}`}
                              >
                                Manage photo
                              </Link>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-4 text-stone-600">
                        {member.email && <p>{member.email}</p>}
                        {member.phone && (
                          <p className="mt-1 text-xs text-stone-400">{member.phone}</p>
                        )}
                        {!member.email && !member.phone && (
                          <span className="text-stone-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-4">
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${statusStyle[member.status]}`}
                        >
                          {member.status}
                        </span>
                      </td>
                      <td className="sticky right-0 bg-white px-3 py-4 text-right">
                        <div className="inline-flex items-center justify-end gap-2 whitespace-nowrap">
                          <TableAction
                            icon="view"
                            label={permissions.update ? "Open profile" : "View profile"}
                            href={`/members/${member.id}`}
                            tone="green"
                          />
                          {role === "admin" && permissions.delete && (
                            <>
                              <TableAction
                                icon="merge"
                                label={`Merge duplicate for ${member.firstName} ${member.lastName}`}
                                onClick={() => {
                                  setMergeSource(member);
                                  setMergeTargetId("");
                                  setMergeSearch("");
                                  setQuery("");
                                  setStatusFilter("");
                                }}
                                tone="amber"
                              />
                              <TableAction
                                icon="delete"
                                label={`Delete ${member.firstName} ${member.lastName}`}
                                onClick={() => void deleteMember(member)}
                                tone="red"
                              />
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            currentPage={currentPage}
            totalItems={members.length}
            onPageChange={setPage}
            itemLabel="members"
          />
        </section>
      </div>
      {showImport && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-stone-950/45 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !importing && !syncingGoogleSheets) {
              setShowImport(false);
            }
          }}
          role="presentation"
        >
          <section
            aria-labelledby="member-import-title"
            aria-modal="true"
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl sm:p-6"
            role="dialog"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-800">
                  Members
                </p>
                <h2 className="mt-1 text-xl font-semibold" id="member-import-title">
                  Enroll members from a spreadsheet
                </h2>
                <p className="mt-2 text-sm leading-6 text-stone-500">
                  Upload CSV or Excel with up to 500 members. Required columns: First name and Last
                  name. Optional columns: Email, Contact number, Birthday, Address, and Status.
                  Every row is checked before any members are added.
                </p>
              </div>
              <button
                aria-label="Close upload dialog"
                className="rounded-lg px-2 py-1 text-stone-500 hover:bg-stone-100"
                disabled={importing || syncingGoogleSheets}
                onClick={() => setShowImport(false)}
                type="button"
              >
                Close
              </button>
            </div>
            <button
              className="mt-4 text-sm font-semibold text-emerald-900 hover:underline"
              onClick={downloadTemplate}
              type="button"
            >
              Download CSV template
            </button>
            <div className="mt-4 rounded-xl border border-emerald-100 bg-emerald-50/60 p-4">
              <p className="text-sm text-stone-700">
                Sync up to 10 connected Google Sheets. Match by email, name and birthday, or a
                unique full name. Changed details are updated and new people are added. Blank cells
                keep existing member values.
              </p>
              <button
                className="mt-3 rounded-xl border border-emerald-800 px-4 py-2.5 text-sm font-semibold text-emerald-900 hover:bg-white disabled:cursor-wait disabled:opacity-60"
                disabled={syncingGoogleSheets || importing}
                onClick={() => void syncGoogleSheets()}
                type="button"
              >
                {syncingGoogleSheets ? "Syncing Google Sheets…" : "Sync from Google Sheets"}
              </button>
            </div>
            <form className="mt-5" onSubmit={importMembers}>
              <label className="block text-sm font-medium">
                Member spreadsheet
                <input
                  accept=".csv,.xlsx,.xls"
                  className="mt-2 block w-full rounded-xl border border-stone-200 bg-white p-3 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:py-2 file:font-semibold file:text-emerald-900"
                  onChange={(event) => setImportFile(event.target.files?.[0] ?? null)}
                  type="file"
                />
              </label>
              <p className="mt-2 text-xs text-stone-500">
                Files are limited to 5 MB. Existing email addresses and matching name plus birthday
                rows are reported; no rows are saved until the sheet is clean.
              </p>
              <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  className="rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-semibold text-stone-700"
                  disabled={importing || syncingGoogleSheets}
                  onClick={() => setShowImport(false)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                  disabled={importing || syncingGoogleSheets || !importFile}
                  type="submit"
                >
                  {importing ? "Checking and saving…" : "Validate and enroll"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      {mergeSource && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-stone-950/45 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !merging) setMergeSource(null);
          }}
          role="presentation"
        >
          <section
            aria-labelledby="member-merge-title"
            aria-modal="true"
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl sm:p-6"
            role="dialog"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-800">
                  Merge duplicate members
                </p>
                <h2 className="mt-1 text-xl font-semibold" id="member-merge-title">
                  Choose the record to keep
                </h2>
                <p className="mt-2 text-sm leading-6 text-stone-600">
                  The duplicate being merged is{" "}
                  <strong>
                    {mergeSource.firstName} {mergeSource.lastName}
                  </strong>
                  . Search for the person's main record, including a nickname or alternate spelling,
                  then select it below.
                </p>
              </div>
              <button
                aria-label="Close merge dialog"
                className="rounded-lg px-2 py-1 text-stone-500 hover:bg-stone-100"
                disabled={merging}
                onClick={() => setMergeSource(null)}
                type="button"
              >
                Close
              </button>
            </div>
            <form className="mt-5 space-y-4" onSubmit={(event) => void mergeMember(event)}>
              <label className="block text-sm font-medium">
                Find the member record to keep
                <input
                  className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-2.5 text-sm outline-none focus:border-amber-700"
                  onChange={(event) => setMergeSearch(event.target.value)}
                  placeholder="Search name, nickname, email, or phone"
                  type="search"
                  value={mergeSearch}
                />
              </label>
              <label className="block text-sm font-medium">
                Main member record
                <select
                  className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm"
                  onChange={(event) => setMergeTargetId(event.target.value)}
                  required
                  value={mergeTargetId}
                >
                  <option value="">Choose the record to keep</option>
                  {members
                    .filter((member) => member.id !== mergeSource.id)
                    .filter((member) => {
                      const searchText =
                        `${member.firstName} ${member.lastName} ${member.preferredName ?? ""} ${member.email ?? ""} ${member.phone ?? ""}`.toLowerCase();
                      return searchText.includes(mergeSearch.trim().toLowerCase());
                    })
                    .map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.firstName} {member.lastName}
                        {member.preferredName ? ` (${member.preferredName})` : ""}
                        {member.email ? ` · ${member.email}` : ""}
                      </option>
                    ))}
                </select>
              </label>
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950">
                The kept record retains its name. Event registrations, attendance, ministry roles,
                member follow-ups, and invite history are moved over. Details that are blank on the
                kept record are filled from the duplicate. The duplicate record is deleted.
              </div>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  className="rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-semibold text-stone-700 disabled:opacity-50"
                  disabled={merging}
                  onClick={() => setMergeSource(null)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="rounded-xl bg-amber-800 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                  disabled={merging || !mergeTargetId}
                  type="submit"
                >
                  {merging ? "Merging records…" : "Review and merge"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
