"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { apiErrorMessage } from "@/lib/client/api-error";
import { BrandLogo } from "@/app/components/brand-logo";
import { FeedbackToast } from "@/app/components/feedback";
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
};

export function RecycleBinWorkspace({ displayName }: { displayName: string }) {
  const [items, setItems] = useState<RecycleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyKey, setBusyKey] = useState("");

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

  async function act(item: RecycleItem, action: "restore" | "delete") {
    if (
      action === "delete" &&
      !window.confirm(
        `Permanently delete “${item.label}” and its linked records? This cannot be undone.`,
      )
    )
      return;
    const key = `${item.type}:${item.id}`;
    setBusyKey(key);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/recycle-bin/${item.type}/${item.id}`, {
        method: action === "restore" ? "PATCH" : "DELETE",
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          apiErrorMessage(
            data,
            action === "restore" ? "Could not restore item." : "Could not permanently delete item.",
          ),
        );
      setItems((current) =>
        current.filter((entry) => entry.type !== item.type || entry.id !== item.id),
      );
      setNotice(
        action === "restore"
          ? `${labels[item.type]} restored.`
          : `${labels[item.type]} permanently deleted.`,
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Recycle-bin action failed.");
      await load();
    } finally {
      setBusyKey("");
    }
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
          <span className="rounded-full bg-stone-100 px-3 py-1.5 text-sm font-medium text-stone-700">
            {items.length} items
          </span>
        </div>
        <section className="mt-6 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse text-left text-sm">
              <thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
                <tr>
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
                    <td className="px-4 py-12 text-center text-stone-500" colSpan={5}>
                      Loading recycle bin…
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td className="px-4 py-12 text-center text-stone-500" colSpan={5}>
                      The recycle bin is empty.
                    </td>
                  </tr>
                ) : (
                  items.map((item) => {
                    const key = `${item.type}:${item.id}`;
                    return (
                      <tr key={key}>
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
                              disabled={busyKey === key}
                              onClick={() => void act(item, "restore")}
                            />
                            <TableAction
                              icon="delete"
                              label="Permanently delete record"
                              tone="red"
                              disabled={busyKey === key}
                              onClick={() => void act(item, "delete")}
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
        </section>
      </div>
    </main>
  );
}
