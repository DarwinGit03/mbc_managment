"use client";

import Link from "next/link";
import { BrandLogo } from "@/app/components/brand-logo";
import { useCallback, useEffect, useState } from "react";
import { MEMBER_STATUSES, type MemberStatus, type Role } from "@/lib/domain";
import { apiErrorMessage } from "@/lib/client/api-error";
import { Pagination, TABLE_PAGE_SIZE } from "../components/pagination";
import { FeedbackToast, useConfirmDialog } from "../components/feedback";
import { LogoutButton } from "../dashboard/logout-button";

type MemberItem = {
  id: number;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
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

export function MemberWorkspace({ displayName, role }: { displayName: string; role: Role }) {
  const [members, setMembers] = useState<MemberItem[]>([]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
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

  return (
    <main className="min-h-screen bg-[#faf9f6] text-stone-900">
      <FeedbackToast message={error} kind="error" onDismiss={() => setError("")} />
      <FeedbackToast message={notice} kind="success" onDismiss={() => setNotice("")} />
      {confirmation.dialog}
      <header className="border-b border-stone-200 bg-white">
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
          <Link
            href="/members/new"
            className="rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-800"
          >
            + Add member
          </Link>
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
          <div className="mt-5 overflow-x-auto">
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
                          Open profile
                        </Link>
                        {role === "admin" && (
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
    </main>
  );
}
