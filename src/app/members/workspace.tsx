"use client";

import Link from "next/link";
import { PhotoPreview } from "@/app/components/photo-preview";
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
  const [truncated, setTruncated] = useState(false);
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
        title: "Delete this member?",
        message: `Delete ${member.firstName} ${member.lastName}? This permanently removes their member record.`,
        confirmLabel: "Delete member",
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
      setNotice(`${member.firstName} ${member.lastName} was deleted.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete person.");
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
      setNotice(`${data.imported} members were enrolled successfully.`);
      await loadMembers();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not import members.");
    } finally {
      setImporting(false);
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
                className="rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-900 hover:bg-emerald-50"
              >
                Upload member list
              </button>
              <Link
                href="/members/new"
                className="rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-800"
              >
                + Add member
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
                  <th className="px-3 py-3 text-right font-medium">Actions</th>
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
                      <td className="px-3 py-4 text-right">
                        <Link
                          href={`/members/${member.id}`}
                          className="px-2 py-1 text-emerald-800 hover:underline"
                        >
                          {permissions.update ? "Open profile" : "View profile"}
                        </Link>
                        {role === "admin" && permissions.delete && (
                          <button
                            onClick={() => void deleteMember(member)}
                            className="px-2 py-1 text-red-700 hover:underline"
                          >
                            Delete
                          </button>
                        )}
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
            if (event.target === event.currentTarget && !importing) setShowImport(false);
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
                disabled={importing}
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
                  disabled={importing}
                  onClick={() => setShowImport(false)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                  disabled={importing || !importFile}
                  type="submit"
                >
                  {importing ? "Checking and saving…" : "Validate and enroll"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
