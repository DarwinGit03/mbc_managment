"use client";

import Link from "next/link";
import { BrandLogo } from "@/app/components/brand-logo";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { SearchableSelect } from "@/app/components/searchable-select";
import { TableAction } from "@/app/components/table-action";
import { apiErrorMessage } from "@/lib/client/api-error";
import { FeedbackToast, useConfirmDialog } from "@/app/components/feedback";
import { LogoutButton } from "@/app/dashboard/logout-button";
import type { Role } from "@/lib/domain";
import type { ModuleActionAccess } from "@/lib/server/module-access";
import { Pagination, TABLE_PAGE_SIZE } from "@/app/components/pagination";

type MemberOption = { id: number; name: string };
type Ministry = {
  id: number;
  name: string;
  description: string | null;
  leaderMemberId: number | null;
  leaderName: string | null;
  isActive: boolean;
  memberCount: number;
  memberIds: number[];
};
type Position = { id: number; name: string; isActive: boolean };
type MinistryForm = { name: string; description: string; leaderId: string; memberIds: number[] };
const inputClass =
  "w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-700";
const blankForm: MinistryForm = { name: "", description: "", leaderId: "", memberIds: [] };

export function MinistriesWorkspace({
  displayName,
  role,
  permissions,
}: {
  displayName: string;
  role: Role;
  permissions: ModuleActionAccess;
}) {
  const [ministries, setMinistries] = useState<Ministry[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [members, setMembers] = useState<MemberOption[]>([]);
  const [form, setForm] = useState<MinistryForm>(blankForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [dialog, setDialog] = useState<"create" | "edit" | "view" | null>(null);
  const [selectedMinistry, setSelectedMinistry] = useState<Ministry | null>(null);
  const [positionDialog, setPositionDialog] = useState(false);
  const [listQuery, setListQuery] = useState("");
  const [page, setPage] = useState(1);
  const [memberQuery, setMemberQuery] = useState("");
  const [positionName, setPositionName] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const confirmation = useConfirmDialog();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/ministries", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not load ministry lists."));
      setMinistries(data.ministries);
      setPositions(data.positions);
      setMembers(data.members);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load ministry lists.");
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

  const visibleMembers = useMemo(() => {
    const query = memberQuery.trim().toLowerCase();
    return query ? members.filter((member) => member.name.toLowerCase().includes(query)) : members;
  }, [members, memberQuery]);
  const visibleMinistries = useMemo(() => {
    const query = listQuery.trim().toLowerCase();
    return query
      ? ministries.filter((ministry) => {
          const memberNames = ministry.memberIds
            .map((id) => members.find((member) => member.id === id)?.name ?? "")
            .join(" ");
          return `${ministry.name} ${ministry.description ?? ""} ${ministry.leaderName ?? ""} ${memberNames}`
            .toLowerCase()
            .includes(query);
        })
      : ministries;
  }, [ministries, members, listQuery]);
  const currentPage = Math.min(
    page,
    Math.max(1, Math.ceil(visibleMinistries.length / TABLE_PAGE_SIZE)),
  );
  const pageMinistries = visibleMinistries.slice(
    (currentPage - 1) * TABLE_PAGE_SIZE,
    currentPage * TABLE_PAGE_SIZE,
  );

  function startCreate() {
    setEditingId(null);
    setSelectedMinistry(null);
    setForm(blankForm);
    setMemberQuery("");
    setDialog("create");
    setError("");
    setNotice("");
  }
  function startEdit(ministry: Ministry) {
    setEditingId(ministry.id);
    setSelectedMinistry(ministry);
    setForm({
      name: ministry.name,
      description: ministry.description ?? "",
      leaderId: ministry.leaderMemberId ? String(ministry.leaderMemberId) : "",
      memberIds: ministry.memberIds,
    });
    setMemberQuery("");
    setDialog("edit");
    setError("");
    setNotice("");
  }
  function showMinistry(ministry: Ministry) {
    setSelectedMinistry(ministry);
    setDialog("view");
  }
  function closeMinistryDialog() {
    setEditingId(null);
    setSelectedMinistry(null);
    setDialog(null);
    setForm(blankForm);
    setMemberQuery("");
  }

  function toggleMember(memberId: number) {
    setForm((current) => ({
      ...current,
      memberIds: current.memberIds.includes(memberId)
        ? current.memberIds.filter((id) => id !== memberId)
        : [...current.memberIds, memberId],
    }));
  }
  function toggleVisibleMembers() {
    const visibleIds = visibleMembers.map((member) => member.id);
    const allSelected =
      visibleIds.length > 0 && visibleIds.every((id) => form.memberIds.includes(id));
    setForm((current) => ({
      ...current,
      memberIds: allSelected
        ? current.memberIds.filter((id) => !visibleIds.includes(id))
        : [...new Set([...current.memberIds, ...visibleIds])],
    }));
  }

  async function saveMinistry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setSaving(true);
    try {
      const response = await fetch(editingId ? `/api/ministries/${editingId}` : "/api/ministries", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          description: form.description,
          leaderMemberId: form.leaderId ? Number(form.leaderId) : null,
          memberIds: form.memberIds,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not save ministry."));
      setNotice(editingId ? `${form.name} updated.` : `${form.name} added.`);
      closeMinistryDialog();
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save ministry.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteMinistry(ministry: Ministry) {
    if (
      !(await confirmation.confirm({
        title: "Move ministry to the recycle bin?",
        message: `Move ${ministry.name} to the recycle bin? An admin can restore it with its roster for 30 days.`,
        confirmLabel: "Move to recycle bin",
        danger: true,
      }))
    )
      return;
    try {
      const response = await fetch(`/api/ministries/${ministry.id}`, { method: "DELETE" });
      const data = response.status === 204 ? null : await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not remove ministry."));
      if (editingId === ministry.id) closeMinistryDialog();
      setNotice(`${ministry.name} moved to the recycle bin.`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove ministry.");
    }
  }

  async function addPosition(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/ministries/positions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: positionName }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not add position."));
      setPositionName("");
      setNotice("Position added.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not add position.");
    }
  }
  async function togglePosition(position: Position) {
    setError("");
    try {
      const response = await fetch("/api/ministries/positions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: position.id, isActive: !position.isActive }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not update position."));
      setNotice(`${position.name} ${position.isActive ? "deactivated" : "activated"}.`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update position.");
    }
  }

  const selectedVisibleCount = visibleMembers.filter((member) =>
    form.memberIds.includes(member.id),
  ).length;
  const closeOnBackdrop = (event: React.MouseEvent<HTMLDivElement>, close: () => void) => {
    if (event.target === event.currentTarget) close();
  };

  return (
    <main className="min-h-screen bg-[#faf9f6] text-stone-900">
      <header className="sticky top-0 z-40 border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8">
          <Link href="/dashboard" className="flex items-center gap-3">
            <BrandLogo />
            <span>
              <span className="block text-sm font-semibold">MBC Management</span>
              <span className="block text-xs text-stone-500">Ministry directory</span>
            </span>
          </Link>
          <div className="flex items-center gap-4">
            <span className="hidden text-right text-sm sm:block">
              {displayName}
              <span className="block text-xs capitalize text-stone-500">{role}</span>
            </span>
            <LogoutButton />
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
        <Link href="/dashboard" className="text-sm text-emerald-800 hover:underline">
          ← Workspace
        </Link>
        <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-800">
              Teams
            </p>
            <h1 className="mt-2 text-3xl font-semibold">Ministries and positions</h1>
            <p className="mt-2 text-sm text-stone-500">
              Manage ministry rosters, heads, and church positions.
            </p>
          </div>
          {permissions.create && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={startCreate}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white"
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
                Add ministry
              </button>
            </div>
          )}
        </div>
        <FeedbackToast message={error} kind="error" onDismiss={() => setError("")} />
        <FeedbackToast message={notice} kind="success" onDismiss={() => setNotice("")} />
        {confirmation.dialog}
        <section className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="font-semibold">Ministry teams</h2>
                <p className="mt-1 text-sm text-stone-500">
                  {visibleMinistries.length} of {ministries.length} ministries
                </p>
              </div>
              <input
                aria-label="Search ministries and people"
                className={`${inputClass} sm:max-w-xs`}
                placeholder="Search ministry or person..."
                value={listQuery}
                onChange={(event) => {
                  setListQuery(event.target.value);
                  setPage(1);
                }}
              />
            </div>
            {loading ? (
              <p className="py-10 text-sm text-stone-500">Loading ministries...</p>
            ) : visibleMinistries.length === 0 ? (
              <p className="py-8 text-sm text-stone-500">
                {ministries.length
                  ? "No ministries or people match your search."
                  : "No ministries yet. Add the first ministry using the button above."}
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[700px] text-left text-sm">
                  <thead className="border-b border-stone-200 text-xs uppercase tracking-wide text-stone-400">
                    <tr>
                      <th className="px-3 py-3">Ministry</th>
                      <th className="px-3 py-3">Head / leader</th>
                      <th className="px-3 py-3">Members</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="sticky right-0 bg-white px-3 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageMinistries.map((ministry) => (
                      <tr key={ministry.id} className="border-b border-stone-100 last:border-0">
                        <td className="px-3 py-4">
                          <p className="font-medium">{ministry.name}</p>
                          {ministry.description && (
                            <p className="mt-1 max-w-xs truncate text-xs text-stone-500">
                              {ministry.description}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-4">
                          {ministry.leaderName ?? (
                            <span className="text-stone-400">Not assigned</span>
                          )}
                        </td>
                        <td className="px-3 py-4">
                          <span className="font-medium">{ministry.memberCount}</span>
                          <span className="text-stone-500">
                            {" "}
                            member{ministry.memberCount === 1 ? "" : "s"}
                          </span>
                        </td>
                        <td className="px-3 py-4">
                          <span
                            className={`rounded-full px-2.5 py-1 text-xs ${ministry.isActive ? "bg-emerald-50 text-emerald-800" : "bg-stone-100 text-stone-500"}`}
                          >
                            {ministry.isActive ? "Active" : "Inactive"}
                          </span>
                        </td>
                        <td className="sticky right-0 bg-white px-3 py-4 text-right">
                          <div className="inline-flex items-center justify-end gap-2 whitespace-nowrap">
                            <TableAction
                              icon="view"
                              label={`View ${ministry.name}`}
                              onClick={() => showMinistry(ministry)}
                            />
                            {permissions.update && (
                              <TableAction
                                icon="edit"
                                label={`Edit ${ministry.name}`}
                                onClick={() => startEdit(ministry)}
                                tone="green"
                              />
                            )}
                            {role === "admin" && permissions.delete && (
                              <TableAction
                                icon="delete"
                                label={`Remove ${ministry.name}`}
                                onClick={() => void deleteMinistry(ministry)}
                                tone="red"
                              />
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {!loading && visibleMinistries.length > 0 && (
              <Pagination
                currentPage={currentPage}
                totalItems={visibleMinistries.length}
                onPageChange={setPage}
                itemLabel="ministries"
              />
            )}
          </div>
          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold">Church positions</h2>
            <p className="mt-1 text-sm text-stone-500">
              {positions.filter((position) => position.isActive).length} active titles
            </p>
            {(permissions.create || permissions.update || permissions.delete) && (
              <button
                type="button"
                onClick={() => setPositionDialog(true)}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-medium text-emerald-800 hover:bg-emerald-50"
              >
                <svg
                  aria-hidden="true"
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path d="M4 5h16M4 12h16M4 19h16" />
                  <circle cx="8" cy="5" r="1" fill="currentColor" />
                  <circle cx="16" cy="12" r="1" fill="currentColor" />
                  <circle cx="10" cy="19" r="1" fill="currentColor" />
                </svg>
                View and manage positions
              </button>
            )}
          </section>
        </section>
      </div>

      {dialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/45 p-4"
          role="presentation"
          onMouseDown={(event) => closeOnBackdrop(event, closeMinistryDialog)}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="ministry-dialog-title"
            className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-800">
                  Ministry
                </p>
                <h2 id="ministry-dialog-title" className="mt-1 text-xl font-semibold">
                  {dialog === "view"
                    ? selectedMinistry?.name
                    : dialog === "edit"
                      ? "Edit ministry"
                      : "Add a ministry"}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeMinistryDialog}
                className="rounded-lg px-2 py-1 text-sm text-stone-500 hover:bg-stone-100"
              >
                Close
              </button>
            </div>
            {dialog === "view" && selectedMinistry ? (
              <div className="mt-5 space-y-5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl bg-stone-50 p-3">
                    <p className="text-xs text-stone-500">Head / leader</p>
                    <p className="mt-1 text-sm font-medium">
                      {selectedMinistry.leaderName ?? "Not assigned"}
                    </p>
                  </div>
                  <div className="rounded-xl bg-stone-50 p-3">
                    <p className="text-xs text-stone-500">Status</p>
                    <p className="mt-1 text-sm font-medium">
                      {selectedMinistry.isActive ? "Active" : "Inactive"}
                    </p>
                  </div>
                </div>
                <div>
                  <p className="text-sm font-medium">Description</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-stone-600">
                    {selectedMinistry.description || "No description recorded."}
                  </p>
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold">Active members involved</h3>
                    <span className="text-xs text-stone-500">
                      {selectedMinistry.memberIds.length} members
                    </span>
                  </div>
                  <ul className="mt-2 grid max-h-64 gap-2 overflow-y-auto rounded-xl border border-stone-200 p-3 sm:grid-cols-2">
                    {selectedMinistry.memberIds.map((id) => (
                      <li key={id} className="rounded-lg bg-stone-50 px-3 py-2 text-sm">
                        {members.find((member) => member.id === id)?.name ??
                          "Member record unavailable"}
                      </li>
                    ))}
                    {selectedMinistry.memberIds.length === 0 && (
                      <li className="py-3 text-sm text-stone-500 sm:col-span-2">
                        No active members assigned.
                      </li>
                    )}
                  </ul>
                </div>
                {permissions.update && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => startEdit(selectedMinistry)}
                      className="rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white"
                    >
                      Edit ministry
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={(event) => void saveMinistry(event)} className="mt-5 space-y-4">
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Ministry name</span>
                  <input
                    required
                    minLength={2}
                    maxLength={120}
                    className={inputClass}
                    value={form.name}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, name: event.target.value }))
                    }
                    placeholder="e.g. Choir"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">
                    Head / leader (active members)
                  </span>
                  <SearchableSelect
                    options={[
                      { value: "", label: "Not assigned" },
                      ...members.map((member) => ({
                        value: String(member.id),
                        label: member.name,
                      })),
                    ]}
                    value={form.leaderId}
                    onChange={(leaderId) => setForm((current) => ({ ...current, leaderId }))}
                    placeholder="Search active members..."
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Description</span>
                  <textarea
                    rows={2}
                    maxLength={1000}
                    className={inputClass}
                    value={form.description}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, description: event.target.value }))
                    }
                  />
                </label>
                <div className="rounded-xl border border-stone-200 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium">
                      Active members involved{" "}
                      <span className="text-stone-500">({form.memberIds.length})</span>
                    </span>
                    {(dialog === "create" ? permissions.create : permissions.update) && (
                      <button
                        type="button"
                        onClick={toggleVisibleMembers}
                        disabled={!visibleMembers.length}
                        className="text-xs font-medium text-emerald-800 disabled:text-stone-400"
                      >
                        {selectedVisibleCount === visibleMembers.length && visibleMembers.length
                          ? "Clear shown"
                          : "Select all shown"}
                      </button>
                    )}
                  </div>
                  <input
                    aria-label="Search active members for ministry"
                    className={`${inputClass} mt-3`}
                    placeholder="Search active members..."
                    value={memberQuery}
                    onChange={(event) => setMemberQuery(event.target.value)}
                  />
                  <div className="mt-2 max-h-56 space-y-1 overflow-y-auto">
                    {visibleMembers.length ? (
                      visibleMembers.map((member) => (
                        <label
                          key={member.id}
                          className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-sm hover:bg-emerald-50"
                        >
                          <input
                            type="checkbox"
                            checked={form.memberIds.includes(member.id)}
                            onChange={() => toggleMember(member.id)}
                            className="size-4 accent-emerald-800"
                          />
                          <span>{member.name}</span>
                        </label>
                      ))
                    ) : (
                      <p className="px-2 py-3 text-sm text-stone-500">
                        No active members match that search.
                      </p>
                    )}
                  </div>
                  <p className="mt-2 text-xs text-stone-500">
                    Select all shown applies to the current search results. Uncheck a name to remove
                    that member.
                  </p>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={closeMinistryDialog}
                    className="rounded-xl border border-stone-200 px-4 py-2.5 text-sm"
                  >
                    Cancel
                  </button>
                  <button
                    disabled={saving}
                    className="rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
                  >
                    {saving ? "Saving..." : dialog === "edit" ? "Save changes" : "Add ministry"}
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}

      {positionDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/45 p-4"
          role="presentation"
          onMouseDown={(event) => closeOnBackdrop(event, () => setPositionDialog(false))}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="positions-dialog-title"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7"
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-800">
                  Directory settings
                </p>
                <h2 id="positions-dialog-title" className="mt-1 text-xl font-semibold">
                  Church positions
                </h2>
                <p className="mt-1 text-sm text-stone-500">
                  Add searchable titles such as Pastor, Deacon, or Youth Leader.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPositionDialog(false)}
                className="rounded-lg px-2 py-1 text-sm text-stone-500 hover:bg-stone-100"
              >
                Close
              </button>
            </div>
            {permissions.create && (
              <form onSubmit={(event) => void addPosition(event)} className="mt-5 flex gap-2">
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  className={inputClass}
                  value={positionName}
                  onChange={(event) => setPositionName(event.target.value)}
                  placeholder="New position"
                />
                <button className="shrink-0 rounded-xl bg-emerald-900 px-3 py-2.5 text-sm font-medium text-white">
                  Add
                </button>
              </form>
            )}
            <div className="mt-4 space-y-2">
              {positions.map((position) => (
                <div
                  key={position.id}
                  className="flex items-center justify-between rounded-lg bg-stone-50 px-3 py-2"
                >
                  <span
                    className={`text-sm ${position.isActive ? "" : "text-stone-400 line-through"}`}
                  >
                    {position.name}
                  </span>
                  {role === "admin" && permissions.delete && (
                    <button
                      onClick={() => void togglePosition(position)}
                      className="text-xs text-emerald-800"
                    >
                      {position.isActive ? "Deactivate" : "Activate"}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
