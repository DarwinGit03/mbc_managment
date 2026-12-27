"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { apiErrorMessage } from "@/lib/client/api-error";
import { BrandLogo } from "@/app/components/brand-logo";
import { FeedbackToast } from "@/app/components/feedback";
import { Pagination, TABLE_PAGE_SIZE } from "@/app/components/pagination";
import { LogoutButton } from "@/app/dashboard/logout-button";
import { TableAction } from "@/app/components/table-action";

type RecycleItem = {
  type: string;
  id: number;
  label: string;
  deletedAt: string;
  expiresAt: string;
  deletedBy: string | null;
};

const labels: Record<string, string> = {
  member: "Member",
  event: "Event",
  invitee: "Invitee",
  invite_history: "Invite history",
  member_event_registration: "Member event registration",
  prayer_request: "Prayer request",
  ministry: "Ministry",
  sunday_school_student: "Sunday School student",
  storage: "Storage item",
};

const MAX_BULK_DELETE = 500;

function itemKey(item: Pick<RecycleItem, "type" | "id">) {
  return `${item.type}:${item.id}`;
}

function ActionIcon({ action }: { action: "restore" | "delete" }) {
  return action === "restore" ? (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3.5 11a8.5 8.5 0 1 0 2.2-5.7L3.5 7.5M3.5 3.5v4h4M12 7v5l3.2 2"
      />
    </svg>
  ) : (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M4 7h16M9 7V4h6v3m3 0-.8 13H6.8L6 7m4 4v5m4-5v5"
      />
    </svg>
  );
}

export function RecycleBinWorkspace({ displayName }: { displayName: string }) {
  const [items, setItems] = useState<RecycleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyKey, setBusyKey] = useState("");
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [confirmation, setConfirmation] = useState<{
    action: "restore" | "delete";
    items: RecycleItem[];
  } | null>(null);
  const [confirmationKeys, setConfirmationKeys] = useState<Set<string>>(() => new Set());
  const [page, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(items.length / TABLE_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageItems = items.slice((currentPage - 1) * TABLE_PAGE_SIZE, currentPage * TABLE_PAGE_SIZE);
  const selectedCount = selectedKeys.size;
  const pageFullySelected =
    pageItems.length > 0 && pageItems.every((item) => selectedKeys.has(itemKey(item)));

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/recycle-bin", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not load the recycle bin."));
      setItems(data.items as RecycleItem[]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load the recycle bin.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function requestConfirmation(itemsToConfirm: RecycleItem[], action: "restore" | "delete") {
    if (itemsToConfirm.length === 0) return;
    setConfirmation({ action, items: itemsToConfirm });
    setConfirmationKeys(new Set(itemsToConfirm.map(itemKey)));
  }

  function confirmSelected(action: "restore" | "delete") {
    requestConfirmation(
      items.filter((item) => selectedKeys.has(itemKey(item))),
      action,
    );
  }

  async function performConfirmation() {
    if (!confirmation) return;
    const { action, items: confirmationItems } = confirmation;
    const chosenItems = confirmationItems.filter((item) => confirmationKeys.has(itemKey(item)));
    if (chosenItems.length === 0) return;

    setBusyKey("bulk");
    setError("");
    setNotice("");
    try {
      const endpoint = action === "restore" ? "bulk-restore" : "bulk-delete";
      const response = await fetch(`/api/admin/recycle-bin/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: chosenItems.map(({ type, id }) => ({ type, id })) }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(
          apiErrorMessage(
            data,
            action === "restore"
              ? "Could not restore selected records."
              : "Could not permanently delete selected records.",
          ),
        );
      }

      const completed = data[action === "restore" ? "restored" : "deleted"] as Array<{
        type: string;
        id: number;
      }>;
      const missing = data.missing as Array<{ type: string; id: number }>;
      const failed = data.failed as Array<{ type: string; id: number }>;
      const removedKeys = new Set([...completed, ...missing].map(itemKey));
      setItems((current) => current.filter((item) => !removedKeys.has(itemKey(item))));
      setSelectedKeys((current) => {
        const next = new Set(current);
        for (const key of removedKeys) next.delete(key);
        return next;
      });
      setNotice(
        `${completed.length} ${completed.length === 1 ? "record" : "records"} ${action === "restore" ? "restored" : "permanently deleted"}.`,
      );
      setConfirmation(null);
      setConfirmationKeys(new Set());
      if (failed.length > 0) {
        setError(
          `${failed.length} record(s) could not be ${action === "restore" ? "restored" : "deleted"}. You can retry them.`,
        );
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Recycle-bin action failed.");
    } finally {
      setBusyKey("");
    }
  }
  function toggleItem(item: RecycleItem) {
    const key = itemKey(item);
    setSelectedKeys((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else if (next.size < MAX_BULK_DELETE) next.add(key);
      return next;
    });
  }

  function togglePage() {
    setSelectedKeys((current) => {
      const next = new Set(current);
      if (pageFullySelected) {
        for (const item of pageItems) next.delete(itemKey(item));
      } else {
        for (const item of pageItems) {
          if (next.size >= MAX_BULK_DELETE) break;
          next.add(itemKey(item));
        }
      }
      return next;
    });
  }

  return (
    <main className="min-h-screen bg-stone-50 text-stone-900">
      <FeedbackToast message={notice} kind="success" onDismiss={() => setNotice("")} />
      <FeedbackToast message={error} kind="error" onDismiss={() => setError("")} />
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-3 sm:px-8">
          <Link href="/dashboard" className="flex items-center gap-3">
            <BrandLogo className="h-10 w-10" />
            <span>
              <span className="block text-sm font-semibold">MBC Management</span>
              <span className="block text-xs text-stone-500">Recycle bin</span>
            </span>
          </Link>
          <div className="flex items-center gap-4">
            <span className="hidden text-sm text-stone-600 sm:inline">{displayName} · Admin</span>
            <LogoutButton />
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Link href="/admin/users" className="text-sm text-emerald-800 hover:underline">
              ← Back to Accounts &amp; roles
            </Link>
            <h1 className="mt-3 text-3xl font-semibold">Recycle bin</h1>
            <p className="mt-2 text-sm text-stone-600">
              Restore deleted records or permanently remove them. Items expire 30 days after
              deletion.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded-full bg-stone-100 px-3 py-1.5 text-sm font-medium text-stone-700">
              {items.length} items
            </span>
            <button
              type="button"
              disabled={selectedCount === 0 || busyKey !== ""}
              onClick={() => confirmSelected("restore")}
              className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-indigo-900 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ActionIcon action="restore" />
              Restore ({selectedCount})
            </button>
            <button
              type="button"
              disabled={selectedCount === 0 || busyKey !== ""}
              onClick={() => confirmSelected("delete")}
              className="inline-flex items-center gap-2 rounded-xl bg-red-700 px-3.5 py-2.5 text-sm font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ActionIcon action="delete" />
              Delete ({selectedCount})
            </button>
          </div>
        </div>
        {selectedCount > 0 && (
          <p className="mt-3 text-xs text-stone-500">
            Selection stays active across pages. Up to {MAX_BULK_DELETE} records can be deleted at
            once.
          </p>
        )}
        <section className="mt-6 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse text-left text-sm">
              <thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="w-12 px-4 py-3">
                    <input
                      type="checkbox"
                      aria-label="Select all records on this page"
                      checked={pageFullySelected}
                      disabled={
                        pageItems.length === 0 ||
                        (selectedCount >= MAX_BULK_DELETE && !pageFullySelected)
                      }
                      onChange={togglePage}
                      className="h-4 w-4 accent-indigo-900"
                    />
                  </th>
                  <th className="px-4 py-3">Record</th>
                  <th className="px-4 py-3">Deleted</th>
                  <th className="px-4 py-3">Auto-delete</th>
                  <th className="px-4 py-3">Deleted by</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {loading ? (
                  <tr>
                    <td className="px-4 py-12 text-center text-stone-500" colSpan={6}>
                      Loading recycle bin…
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td className="px-4 py-12 text-center text-stone-500" colSpan={6}>
                      The recycle bin is empty.
                    </td>
                  </tr>
                ) : (
                  pageItems.map((item) => {
                    const key = itemKey(item);
                    return (
                      <tr key={key}>
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            aria-label={`Select ${item.label || labels[item.type] || "record"}`}
                            checked={selectedKeys.has(key)}
                            disabled={!selectedKeys.has(key) && selectedCount >= MAX_BULK_DELETE}
                            onChange={() => toggleItem(item)}
                            className="h-4 w-4 accent-indigo-900"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <span className="block font-medium">
                            {item.label || "Untitled record"}
                          </span>
                          <span className="mt-1 block text-xs text-stone-500">
                            {labels[item.type] ?? item.type}
                          </span>
                        </td>
                        <td className="px-4 py-3">{item.deletedAt}</td>
                        <td className="px-4 py-3">{item.expiresAt}</td>
                        <td className="px-4 py-3">{item.deletedBy || "Unknown user"}</td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-2">
                            <TableAction
                              icon="restore"
                              label="Restore record"
                              tone="green"
                              disabled={busyKey === key || busyKey === "bulk"}
                              onClick={() => requestConfirmation([item], "restore")}
                            />
                            <TableAction
                              icon="delete"
                              label="Permanently delete record"
                              tone="red"
                              disabled={busyKey === key || busyKey === "bulk"}
                              onClick={() => requestConfirmation([item], "delete")}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          {!loading && items.length > 0 && (
            <Pagination
              currentPage={currentPage}
              totalItems={items.length}
              onPageChange={setPage}
              itemLabel="recycle-bin records"
            />
          )}
        </section>
      </div>
      {confirmation && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && busyKey === "") {
              setConfirmation(null);
              setConfirmationKeys(new Set());
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="recycle-confirm-title"
            className="max-h-[85vh] w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-xl"
          >
            <div className="border-b border-stone-200 px-5 py-4 sm:px-6">
              <h2 id="recycle-confirm-title" className="text-lg font-semibold">
                {confirmation.action === "restore"
                  ? "Confirm restore"
                  : "Confirm permanent deletion"}
              </h2>
              <p className="mt-1 text-sm text-stone-600">
                {confirmation.action === "restore"
                  ? "Review the checked records you want to restore."
                  : "Review the checked records. Permanent deletion cannot be undone."}
              </p>
            </div>
            <div className="max-h-[50vh] overflow-y-auto p-3 sm:p-4">
              <div className="mb-2 flex items-center justify-between rounded-lg bg-stone-50 px-3 py-2 text-sm">
                <span className="font-medium">
                  {confirmationKeys.size} of {confirmation.items.length} selected
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setConfirmationKeys(
                      confirmationKeys.size === confirmation.items.length
                        ? new Set()
                        : new Set(confirmation.items.map(itemKey)),
                    )
                  }
                  className="text-xs font-semibold text-indigo-900 hover:underline"
                >
                  {confirmationKeys.size === confirmation.items.length ? "Clear all" : "Select all"}
                </button>
              </div>
              <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200">
                {confirmation.items.map((item) => {
                  const key = itemKey(item);
                  return (
                    <li key={key}>
                      <label className="flex cursor-pointer items-start gap-3 px-3 py-3 hover:bg-stone-50">
                        <input
                          type="checkbox"
                          checked={confirmationKeys.has(key)}
                          onChange={() =>
                            setConfirmationKeys((current) => {
                              const next = new Set(current);
                              if (next.has(key)) next.delete(key);
                              else next.add(key);
                              return next;
                            })
                          }
                          className="mt-0.5 h-4 w-4 accent-indigo-900"
                        />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">
                            {item.label || "Untitled record"}
                          </span>
                          <span className="mt-0.5 block text-xs text-stone-500">
                            {labels[item.type] ?? item.type} · Deleted {item.deletedAt}
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className="flex justify-end gap-2 border-t border-stone-200 px-5 py-4 sm:px-6">
              <button
                type="button"
                disabled={busyKey !== ""}
                onClick={() => {
                  setConfirmation(null);
                  setConfirmationKeys(new Set());
                }}
                className="rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-medium hover:bg-stone-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmationKeys.size === 0 || busyKey !== ""}
                onClick={() => void performConfirmation()}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 ${confirmation.action === "restore" ? "bg-indigo-900 hover:bg-indigo-800" : "bg-red-700 hover:bg-red-800"}`}
              >
                <ActionIcon action={confirmation.action} />
                {confirmation.action === "restore" ? "Restore" : "Permanently delete"} (
                {confirmationKeys.size})
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
