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
import { TableAction } from "@/app/components/table-action";
import {
  canRoleViewModule,
  canRolePerformModuleAction,
  PERMISSION_CATALOG,
  MODULES,
  MODULE_ACTIONS,
  type ModuleAction,
  type ModuleActionOverrides,
  type ModuleKey,
  type ModuleOverrides,
} from "@/lib/server/module-access";

type Account = {
  id: number;
  email: string | null;
  username: string;
  memberId: number | null;
  displayName: string;
  role: Role;
  accessRoleId: number;
  accessRoleName: string;
  rolePermissions: Partial<Record<ModuleKey, Partial<Record<"view" | ModuleAction, boolean>>>>;
  isActive: boolean;
  moduleOverrides: ModuleOverrides;
  moduleActionOverrides: ModuleActionOverrides;
  moduleAccess: ModuleKey[];
  moduleActions: Record<ModuleKey, Record<ModuleAction, boolean>>;
};
type AccessRoleOption = { id: number; name: string; baseRole: Role };
type MemberOption = {
  id: number;
  firstName: string;
  lastName: string;
  email: string | null;
  hasAccount: boolean;
};
const blank = { memberId: "", username: "", accessRoleId: "", password: "" };

export function UsersWorkspace({
  displayName,
  currentUserId,
}: {
  displayName: string;
  currentUserId: number;
}) {
  const [users, setUsers] = useState<Account[]>([]);
  const [members, setMembers] = useState<MemberOption[]>([]);
  const [accessRoles, setAccessRoles] = useState<AccessRoleOption[]>([]);
  const [form, setForm] = useState(blank);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const confirmation = useConfirmDialog();
  const [saving, setSaving] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [accessAccount, setAccessAccount] = useState<Account | null>(null);
  const [editAccount, setEditAccount] = useState<Account | null>(null);
  const [editUsername, setEditUsername] = useState("");
  const [editAccessRoleId, setEditAccessRoleId] = useState("");
  const [editPassword, setEditPassword] = useState("");
  const [savingAccount, setSavingAccount] = useState(false);
  const [moduleSelections, setModuleSelections] = useState<Record<
    ModuleKey,
    "default" | "allow" | "deny"
  > | null>(null);
  const [actionSelections, setActionSelections] = useState<Record<
    ModuleKey,
    Record<ModuleAction, "default" | "allow" | "deny">
  > | null>(null);
  const [savingModuleAccess, setSavingModuleAccess] = useState(false);
  const [page, setPage] = useState(1);
  const [permissionPage, setPermissionPage] = useState(1);
  const currentPage = Math.min(page, Math.max(1, Math.ceil(users.length / TABLE_PAGE_SIZE)));
  const pageUsers = users.slice((currentPage - 1) * TABLE_PAGE_SIZE, currentPage * TABLE_PAGE_SIZE);
  const currentPermissionPage = Math.min(
    permissionPage,
    Math.max(1, Math.ceil(PERMISSION_CATALOG.length / TABLE_PAGE_SIZE)),
  );
  const pagePermissions = PERMISSION_CATALOG.slice(
    (currentPermissionPage - 1) * TABLE_PAGE_SIZE,
    currentPermissionPage * TABLE_PAGE_SIZE,
  );
  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/users", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not load accounts."));
      setUsers(data.users);
      setMembers(data.members);
      setAccessRoles(data.accessRoles);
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
        body: JSON.stringify({
          ...form,
          memberId: Number(form.memberId),
          accessRoleId: Number(form.accessRoleId),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not create account."));
      setForm(blank);
      setShowPassword(false);
      setPage(1);
      setNotice(
        `Created ${data.user.displayName}'s ${data.user.accessRoleName} account (${data.user.username}). ${data.emailSent ? `Temporary sign-in details sent to ${data.user.email}.` : data.user.email ? "Email was not sent. Share the temporary password you entered before submitting." : "No email is saved on the selected member. Share the temporary password you entered before submitting."}`,
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create account.");
    } finally {
      setSaving(false);
    }
  }

  async function saveAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editAccount) return;
    setSavingAccount(true);
    setError("");
    setNotice("");
    const payload: { username: string; accessRoleId?: number; password?: string } = {
      username: editUsername,
    };
    if (Number(editAccessRoleId) !== editAccount.accessRoleId)
      payload.accessRoleId = Number(editAccessRoleId);
    if (editPassword) payload.password = editPassword;
    try {
      const response = await fetch(`/api/admin/users/${editAccount.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not update account."));
      setUsers((items) => items.map((item) => (item.id === editAccount.id ? data.user : item)));
      setEditAccount(null);
      setEditPassword("");
      setNotice(
        editPassword
          ? `Updated ${data.user.displayName}'s account and password. Share the new password securely.`
          : `Updated ${data.user.displayName}'s account.`,
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update account.");
    } finally {
      setSavingAccount(false);
    }
  }

  async function update(
    user: Account,
    patch: Partial<Pick<Account, "accessRoleId" | "isActive">>,
  ): Promise<Account | null> {
    if (
      user.id === currentUserId &&
      (patch.accessRoleId !== undefined || patch.isActive === false)
    ) {
      setError("For account safety, you cannot change your own role or disable your own account.");
      return null;
    }
    if (
      patch.isActive === false &&
      !(await confirmation.confirm({
        title: "Disable this account?",
        message: `${user.displayName} will no longer be able to sign in until an admin enables the account again.`,
        confirmLabel: "Disable account",
        danger: true,
      }))
    )
      return null;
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
      return data.user as Account;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update account.");
      return null;
    }
  }

  function openModuleAccess(user: Account) {
    setPermissionPage(1);
    setAccessAccount(user);
    setModuleSelections(
      Object.fromEntries(
        MODULES.map((module) => {
          const allowed = user.moduleOverrides[module.key];
          return [module.key, allowed === undefined ? "default" : allowed ? "allow" : "deny"];
        }),
      ) as Record<ModuleKey, "default" | "allow" | "deny">,
    );
    setActionSelections(
      Object.fromEntries(
        MODULES.map((module) => [
          module.key,
          Object.fromEntries(
            MODULE_ACTIONS.map((action) => {
              const allowed = user.moduleActionOverrides[module.key]?.[action];
              return [action, allowed === undefined ? "default" : allowed ? "allow" : "deny"];
            }),
          ),
        ]),
      ) as Record<ModuleKey, Record<ModuleAction, "default" | "allow" | "deny">>,
    );
  }

  async function changeAccessRole(nextRoleId: number) {
    if (!accessAccount || accessAccount.accessRoleId === nextRoleId) return;
    const nextRole = accessRoles.find((role) => role.id === nextRoleId);
    if (
      nextRole?.baseRole === "admin" &&
      !(await confirmation.confirm({
        title: "Grant administrator access?",
        message: `${accessAccount.displayName} will receive unrestricted administrator access to every module.`,
        confirmLabel: "Grant administrator access",
        danger: true,
      }))
    ) {
      return;
    }
    setSavingModuleAccess(true);
    try {
      const updated = await update(accessAccount, { accessRoleId: nextRoleId });
      if (updated?.role === "admin") {
        setAccessAccount(null);
        setModuleSelections(null);
        setActionSelections(null);
      } else if (updated) {
        openModuleAccess(updated);
      }
    } finally {
      setSavingModuleAccess(false);
    }
  }

  async function saveModuleAccess(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessAccount || !moduleSelections || !actionSelections) return;
    setSavingModuleAccess(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/users/${accessAccount.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          moduleOverrides: MODULES.map((module) => ({
            moduleKey: module.key,
            allowed:
              moduleSelections[module.key] === "default"
                ? null
                : moduleSelections[module.key] === "allow",
          })),
          moduleActionOverrides: MODULES.flatMap((module) =>
            MODULE_ACTIONS.map((action) => ({
              moduleKey: module.key,
              action,
              allowed:
                actionSelections[module.key][action] === "default"
                  ? null
                  : actionSelections[module.key][action] === "allow",
            })),
          ),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not update module access."));
      setUsers((items) => items.map((item) => (item.id === accessAccount.id ? data.user : item)));
      setNotice(`Updated module access for ${accessAccount.displayName}.`);
      setAccessAccount(null);
      setModuleSelections(null);
      setActionSelections(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update module access.");
    } finally {
      setSavingModuleAccess(false);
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
          <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
            <p className="text-sm text-stone-500">
              Create accounts and manage their assigned access role.
            </p>
            <nav aria-label="Account administration tools" className="flex flex-wrap gap-2">
              <Link
                href="/admin/roles"
                className="inline-flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm font-medium text-emerald-900 shadow-sm transition hover:border-emerald-200 hover:bg-emerald-50"
              >
                <svg
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path d="M12 3 19 6v5c0 4.5-3 7.6-7 10-4-2.4-7-5.5-7-10V6l7-3Z" />
                  <path d="m9 12 2 2 4-4" />
                </svg>
                <span>Manage roles</span>
              </Link>
              <Link
                href="/admin/recycle-bin"
                className="inline-flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm font-medium text-emerald-900 shadow-sm transition hover:border-amber-200 hover:bg-amber-50"
              >
                <svg
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3" />
                </svg>
                <span>Recycle bin</span>
              </Link>
            </nav>
          </div>
        </div>
        <p className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          For account safety, administrators cannot change their own role, permissions, or account
          status here.
        </p>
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
                    <th className="sticky right-0 bg-white px-2 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pageUsers.map((user) => (
                    <tr key={user.id} className="border-b border-stone-100 last:border-0">
                      <td className="sticky right-0 bg-white px-2 py-4">
                        <p className="font-medium">{user.displayName}</p>
                        <p className="text-xs text-stone-500">{user.email ?? "No email on file"}</p>
                      </td>
                      <td className="px-2 py-4">{user.username}</td>
                      <td className="px-2 py-4">
                        <span className="font-medium">{user.accessRoleName}</span>
                        <span className="block text-xs capitalize text-stone-500">
                          {user.role} security boundary
                        </span>
                      </td>
                      <td className="px-2 py-4">
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs ${user.isActive ? "bg-emerald-50 text-emerald-800" : "bg-stone-100 text-stone-500"}`}
                        >
                          {user.isActive ? "Active" : "Disabled"}
                        </span>
                      </td>
                      <td className="px-2 py-4">
                        <div className="inline-flex items-center gap-2 whitespace-nowrap">
                          <TableAction
                            icon="edit"
                            label={`Edit username or password for ${user.displayName}`}
                            tone="neutral"
                            onClick={() => {
                              setEditAccount(user);
                              setEditUsername(user.username);
                              setEditAccessRoleId(String(user.accessRoleId));
                              setEditPassword("");
                            }}
                          />
                          {user.isActive && user.id !== currentUserId && (
                            <TableAction
                              icon="access"
                              label={`Manage access for ${user.displayName}`}
                              tone="blue"
                              onClick={() => openModuleAccess(user)}
                            />
                          )}
                          {user.id !== currentUserId && (
                            <TableAction
                              icon="toggle"
                              label={`${user.isActive ? "Disable" : "Enable"} ${user.displayName}`}
                              onClick={() => void update(user, { isActive: !user.isActive })}
                              tone={user.isActive ? "amber" : "green"}
                            />
                          )}
                          {user.id === currentUserId && (
                            <span className="text-xs text-stone-500">Current account</span>
                          )}
                        </div>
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
            <form onSubmit={create} autoComplete="off" className="mt-5 space-y-4">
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
                    <span className="text-stone-500">Account email from member profile:</span>{" "}
                    {members.find((member) => member.id === Number(form.memberId))?.email ??
                      "Not on file; username login will be used"}
                  </p>
                  <p className="mt-1 text-xs text-stone-500">
                    When SMTP email is configured, temporary sign-in details are sent to this
                    address after account creation.
                  </p>
                </div>
              )}
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium">Username</span>
                <input
                  required
                  name="username"
                  data-preserve-case="true"
                  autoComplete="off"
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
                  name="password"
                  data-preserve-case="true"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={72}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm"
                />
                <span className="mt-1 flex items-center justify-between text-xs text-stone-400">
                  <span>
                    8+ characters with uppercase, lowercase, number, and special character.
                  </span>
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
                <span className="mb-1.5 block text-sm font-medium">Access role</span>
                <select
                  required
                  value={form.accessRoleId}
                  onChange={(e) => setForm({ ...form, accessRoleId: e.target.value })}
                  className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm"
                >
                  <option value="">Choose an access role</option>
                  {accessRoles.map((role) => (
                    <option key={role.id} value={role.id}>
                      {role.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                disabled={saving || !form.memberId || !form.accessRoleId}
                className="w-full rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
              >
                {saving ? "Creating…" : "Create account"}
              </button>
            </form>
          </section>
        </div>
      </div>
      {accessAccount && moduleSelections && actionSelections && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-stone-950/50 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !savingModuleAccess) {
              setAccessAccount(null);
              setModuleSelections(null);
              setActionSelections(null);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="module-access-title"
            className="flex h-[calc(100dvh-2rem)] max-h-[900px] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-stone-200 p-5 sm:px-7">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-800">
                  Account access
                </p>
                <h2 id="module-access-title" className="mt-1 text-xl font-semibold">
                  Access for {accessAccount.displayName}
                </h2>
                <p className="mt-1 text-sm text-stone-500">
                  Role permissions are inherited unless you set a user-specific override.
                </p>
              </div>
              <button
                type="button"
                disabled={savingModuleAccess}
                onClick={() => {
                  setAccessAccount(null);
                  setModuleSelections(null);
                  setActionSelections(null);
                }}
                className="rounded-lg px-2 py-1 text-sm text-stone-500 hover:bg-stone-100 disabled:opacity-50"
              >
                Close
              </button>
            </div>
            <div className="border-b border-stone-200 p-4 sm:p-5">
              <label className="block max-w-xl text-sm font-medium">
                Assign role
                <select
                  value={accessAccount.accessRoleId}
                  disabled={savingModuleAccess}
                  onChange={(event) => void changeAccessRole(Number(event.target.value))}
                  className="mt-1.5 block w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2.5"
                >
                  {accessRoles.map((role) => (
                    <option key={role.id} value={role.id}>
                      {role.name}
                    </option>
                  ))}
                </select>
              </label>
              <p className="mt-2 text-xs text-stone-500">
                Changing the assigned role clears this account&apos;s individual overrides.
              </p>
            </div>
            {accessAccount.role === "admin" ? (
              <p className="m-5 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
                Administrator accounts always have unrestricted access. Change the assigned role
                above to remove administrator access; the permission matrix applies after the new
                role is assigned.
              </p>
            ) : (
              <form onSubmit={saveModuleAccess} className="flex min-h-0 flex-1 flex-col">
                <div className="shrink-0 border-b border-stone-200 p-4 sm:p-5">
                  <h3 className="font-semibold">Individual access</h3>
                  <p className="mt-1 text-sm text-stone-500">
                    Allow adds access, Deny removes access inherited from the role, and Inherit
                    follows the role.
                  </p>
                </div>
                <div className="min-h-0 flex-1 overflow-auto overscroll-contain">
                  <table className="w-full min-w-[780px] text-left text-sm">
                    <thead className="sticky top-0 z-10 bg-stone-50 text-xs font-semibold text-stone-700">
                      <tr>
                        <th className="px-4 py-3 sm:px-5">Permission</th>
                        <th className="px-3 py-3">Role access</th>
                        <th className="px-3 py-3">Effective access</th>
                        <th className="px-4 py-3 sm:px-5">User override</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagePermissions.map((permission) => {
                        const { moduleKey, action } = permission;
                        const isView = action === "view";
                        const moduleOverride = moduleSelections[moduleKey];
                        const roleView =
                          canRoleViewModule(accessAccount.role, moduleKey) &&
                          (accessAccount.rolePermissions[moduleKey]?.view ??
                            accessAccount.moduleAccess.includes(moduleKey));
                        const effectiveModule =
                          canRoleViewModule(accessAccount.role, moduleKey) &&
                          (moduleOverride === "default" ? roleView : moduleOverride === "allow");
                        const roleCan = isView
                          ? canRoleViewModule(accessAccount.role, moduleKey)
                          : canRolePerformModuleAction(
                              accessAccount.role,
                              moduleKey,
                              action as ModuleAction,
                            );
                        const roleGrant =
                          accessAccount.rolePermissions[moduleKey]?.[action] ??
                          (isView
                            ? roleView
                            : (accessAccount.moduleActions[moduleKey]?.[action as ModuleAction] ??
                              false));
                        const override = isView
                          ? moduleOverride
                          : actionSelections[moduleKey][action as ModuleAction];
                        const effective = isView
                          ? effectiveModule
                          : effectiveModule &&
                            roleCan &&
                            (override === "default" ? roleGrant : override === "allow");
                        const roleAllowed = roleGrant && roleCan && (isView || roleView);
                        return (
                          <tr key={permission.key} className="border-t border-stone-200">
                            <td className="px-4 py-3 sm:px-5">
                              <strong className="block">{permission.label}</strong>
                              <span className="text-xs text-stone-500">
                                {permission.description}
                              </span>
                            </td>
                            <td className="px-3 py-3">{roleAllowed ? "Granted" : "Not granted"}</td>
                            <td className="px-3 py-3">
                              <span
                                className={`rounded-md px-2 py-1 text-xs font-semibold ${effective ? "bg-emerald-100 text-emerald-800" : "bg-stone-200 text-stone-600"}`}
                              >
                                {effective ? "Allowed" : "Denied"}
                              </span>
                            </td>
                            <td className="px-4 py-3 sm:px-5">
                              <select
                                aria-label={`${permission.label} user override`}
                                value={override}
                                disabled={!roleCan}
                                onChange={(event) => {
                                  const value = event.target.value as "default" | "allow" | "deny";
                                  if (isView)
                                    setModuleSelections((current) =>
                                      current ? { ...current, [moduleKey]: value } : current,
                                    );
                                  else
                                    setActionSelections((current) =>
                                      current
                                        ? {
                                            ...current,
                                            [moduleKey]: {
                                              ...current[moduleKey],
                                              [action as ModuleAction]: value,
                                            },
                                          }
                                        : current,
                                    );
                                }}
                                className="w-full rounded-md border border-stone-200 bg-stone-100 px-2.5 py-2 disabled:cursor-not-allowed disabled:text-stone-400"
                              >
                                <option value="default">Inherit</option>
                                <option value="allow">Allowed</option>
                                <option value="deny">Denied</option>
                              </select>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <Pagination
                    currentPage={currentPermissionPage}
                    totalItems={PERMISSION_CATALOG.length}
                    onPageChange={setPermissionPage}
                    itemLabel="permissions"
                  />
                </div>
                <div className="shrink-0 border-t border-stone-200 bg-white px-4 py-3 sm:px-5">
                  <p className="mb-3 text-xs text-stone-500">
                    Role-level restrictions and API checks remain in force. Individual overrides
                    cannot exceed the assigned role&apos;s security boundary.
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      disabled={savingModuleAccess}
                      onClick={() => {
                        setAccessAccount(null);
                        setModuleSelections(null);
                        setActionSelections(null);
                      }}
                      className="rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-medium"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingModuleAccess}
                      className="rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {savingModuleAccess ? "Saving..." : "Save permissions"}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </section>
        </div>
      )}
      {editAccount && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-stone-950/50 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !savingAccount) setEditAccount(null);
          }}
        >
          <form
            onSubmit={saveAccount}
            className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl sm:p-6"
          >
            <h2 className="text-xl font-semibold">Edit account</h2>
            <p className="mt-1 text-sm text-stone-600">{editAccount.displayName}</p>
            <label className="mt-5 block">
              <span className="mb-1.5 block text-sm font-medium">Username</span>
              <input
                required
                name="username"
                data-preserve-case="true"
                minLength={3}
                maxLength={80}
                pattern="[A-Za-z0-9._-]+"
                value={editUsername}
                onChange={(event) => setEditUsername(event.target.value)}
                className="w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm"
              />
            </label>
            <label className="mt-4 block">
              <span className="mb-1.5 block text-sm font-medium">Access role</span>
              <select
                required
                value={editAccessRoleId}
                onChange={(event) => setEditAccessRoleId(event.target.value)}
                className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm"
              >
                {accessRoles.map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name}
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-xs text-stone-500">
                Changing role resets this account&apos;s individual permission overrides.
              </span>
            </label>
            <label className="mt-4 block">
              <span className="mb-1.5 block text-sm font-medium">New password</span>
              <input
                name="password"
                data-preserve-case="true"
                type="password"
                autoComplete="new-password"
                minLength={8}
                maxLength={72}
                value={editPassword}
                onChange={(event) => setEditPassword(event.target.value)}
                className="w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm"
              />
              <span className="mt-1 block text-xs text-stone-500">
                Leave blank to keep the current password. New passwords need uppercase, lowercase, a
                number, and a special character.
              </span>
            </label>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                disabled={savingAccount}
                onClick={() => setEditAccount(null)}
                className="rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingAccount}
                className="rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {savingAccount ? "Saving..." : "Save account"}
              </button>
            </div>
          </form>
        </div>
      )}
      {confirmation.dialog}
    </main>
  );
}
