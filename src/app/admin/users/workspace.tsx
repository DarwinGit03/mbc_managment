"use client";

import Link from "next/link";
import { BrandLogo } from "@/app/components/brand-logo";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { Role } from "@/lib/domain";
import { apiErrorMessage } from "@/lib/client/api-error";
import { LogoutButton } from "@/app/dashboard/logout-button";
import { FeedbackToast } from "@/app/components/feedback";
import { useConfirmDialog } from "@/app/components/feedback";
import { Pagination, TABLE_PAGE_SIZE } from "@/app/components/pagination";
import { SearchableSelect } from "@/app/components/searchable-select";

type Account = {
  id: number;
  email: string | null;
  username: string;
  memberId: number | null;
  displayName: string;
  role: Role;
  isActive: boolean;
};
type MemberOption = {
  id: number;
  firstName: string;
  lastName: string;
  email: string | null;
  hasAccount: boolean;
};
const blank = { memberId: "", username: "", role: "member" as Role, password: "" };

export function UsersWorkspace({ displayName }: { displayName: string }) {
  const [users, setUsers] = useState<Account[]>([]);
  const [members, setMembers] = useState<MemberOption[]>([]);
  const [form, setForm] = useState(blank);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const confirmation = useConfirmDialog();
  const [saving, setSaving] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [page, setPage] = useState(1);
  const currentPage = Math.min(page, Math.max(1, Math.ceil(users.length / TABLE_PAGE_SIZE)));
  const pageUsers = users.slice((currentPage - 1) * TABLE_PAGE_SIZE, currentPage * TABLE_PAGE_SIZE);
  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/users", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not load accounts."));
      setUsers(data.users);
      setMembers(data.members);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load accounts.");
    }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, memberId: Number(form.memberId) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not create account."));
      setForm({ ...blank, password: data.emailSent ? "" : form.password });
      setShowPassword(false);
      setPage(1);
      setNotice(
        `Created ${data.user.displayName}'s ${data.user.role} account (${data.user.username}). ${data.emailSent ? `Temporary sign-in details sent to ${data.user.email}.` : "Email was not sent. The password remains in the form so you can share it privately."}`,
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create account.");
    } finally {
      setSaving(false);
    }
  }

  async function update(user: Account, patch: Partial<Pick<Account, "role" | "isActive">>) {
    if (
      patch.isActive === false &&
      !(await confirmation.confirm({
        title: "Disable this account?",
        message: `${user.displayName} will no longer be able to sign in until an admin enables the account again.`,
        confirmLabel: "Disable account",
        danger: true,
      }))
    )
      return;
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not update account."));
      setUsers((items) => items.map((item) => (item.id === user.id ? data.user : item)));
      setNotice(`Updated ${user.displayName}'s access.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update account.");
    }
  }

  return (
    <main className="min-h-screen bg-[#faf9f6] text-stone-900">
      <FeedbackToast message={error} kind="error" onDismiss={() => setError("")} />
      <FeedbackToast message={notice} kind="success" onDismiss={() => setNotice("")} />
      <header className="sticky top-0 z-40 border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4 sm:px-10">
          <Link href="/dashboard" className="flex items-center gap-3">
            <BrandLogo />
            <span>
              <span className="block text-sm font-semibold">MBC Management</span>
              <span className="block text-xs text-stone-500">Account administration</span>
            </span>
          </Link>
          <div className="flex items-center gap-4">
            <span className="hidden text-sm sm:inline">{displayName} · Admin</span>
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
            Access control
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Accounts & roles</h1>
          <p className="mt-2 text-sm text-stone-500">
            Create member and leader logins, or change access for an existing account.
          </p>
        </div>
        <div className="mt-7 grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(300px,0.8fr)]">
          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold">Current accounts</h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[650px] text-left text-sm">
                <thead>
                  <tr className="border-b text-xs uppercase tracking-wide text-stone-400">
                    <th className="px-2 py-3">Person</th>
                    <th className="px-2 py-3">Username</th>
                    <th className="px-2 py-3">Role</th>
                    <th className="px-2 py-3">Status</th>
                    <th className="px-2 py-3">Access</th>
                  </tr>
                </thead>
                <tbody>
                  {pageUsers.map((user) => (
                    <tr key={user.id} className="border-b border-stone-100 last:border-0">
                      <td className="px-2 py-4">
                        <p className="font-medium">{user.displayName}</p>
                        <p className="text-xs text-stone-500">{user.email ?? "No email on file"}</p>
                      </td>
                      <td className="px-2 py-4">{user.username}</td>
                      <td className="px-2 py-4">
                        <select
                          aria-label={`Role for ${user.displayName}`}
                          value={user.role}
                          onChange={(e) => void update(user, { role: e.target.value as Role })}
                          className="rounded-lg border border-stone-200 bg-white px-2 py-1.5 capitalize"
                          disabled={!user.isActive}
                        >
                          <option value="admin">Admin</option>
                          <option value="leader">Leader</option>
                          <option value="member">Member</option>
                        </select>
                      </td>
                      <td className="px-2 py-4">
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs ${user.isActive ? "bg-emerald-50 text-emerald-800" : "bg-stone-100 text-stone-500"}`}
                        >
                          {user.isActive ? "Active" : "Disabled"}
                        </span>
                      </td>
                      <td className="px-2 py-4">
                        <button
                          onClick={() => void update(user, { isActive: !user.isActive })}
                          className="text-sm text-emerald-800 hover:underline"
                        >
                          {user.isActive ? "Disable" : "Enable"}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {users.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-stone-500">
                        Loading accounts…
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={currentPage}
              totalItems={users.length}
              onPageChange={setPage}
              itemLabel="accounts"
            />
          </section>
          <section className="h-fit rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold">Create an account</h2>
            <p className="mt-1 text-sm text-stone-500">
              Choose a saved member. Their profile supplies the name and email.
            </p>
            <form onSubmit={create} className="mt-5 space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium">Member</span>
                <SearchableSelect
                  options={members
                    .filter((member) => !member.hasAccount)
                    .map((member) => ({
                      value: String(member.id),
                      label: `${member.firstName} ${member.lastName}${member.email ? ` · ${member.email}` : " · no email"}`,
                    }))}
                  value={form.memberId}
                  onChange={(value) => {
                    const selected = members.find((member) => member.id === Number(value));
                    const username = selected
                      ? `${selected.firstName}.${selected.lastName}`
                          .toLowerCase()
                          .replace(/[^a-z0-9._-]/g, "")
                          .replace(/\.+/g, ".")
                          .slice(0, 80)
                      : "";
                    setForm({ ...form, memberId: value, username });
                  }}
                  placeholder="Search member name or email..."
                />
              </label>
              {form.memberId && (
                <div className="rounded-xl bg-stone-50 p-3 text-sm">
                  <p>
                    <span className="text-stone-500">Email:</span>{" "}
                    {members.find((member) => member.id === Number(form.memberId))?.email ??
                      "Not on file; username login will be used"}
                  </p>
                </div>
              )}
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium">Username</span>
                <input
                  required
                  minLength={3}
                  maxLength={80}
                  pattern="[A-Za-z0-9._-]+"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  className="w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm"
                />
                <span className="mt-1 block text-xs text-stone-400">
                  Suggested from the member name; they can use this or their email to sign in.
                </span>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium">Temporary password</span>
                <input
                  required
                  type={showPassword ? "text" : "password"}
                  minLength={12}
                  maxLength={72}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm"
                />
                <span className="mt-1 flex items-center justify-between text-xs text-stone-400">
                  <span>At least 12 characters. Share it privately if email is unavailable.</span>
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    className="text-emerald-800"
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </span>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium">Role</span>
                <select
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value as Role })}
                  className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm"
                >
                  <option value="member">Member</option>
                  <option value="leader">Leader / official</option>
                  <option value="admin">Admin</option>
                </select>
              </label>
              <button
                disabled={saving || !form.memberId}
                className="w-full rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
              >
                {saving ? "Creating…" : "Create account"}
              </button>
            </form>
          </section>
        </div>
      </div>
      {confirmation.dialog}
    </main>
  );
}
