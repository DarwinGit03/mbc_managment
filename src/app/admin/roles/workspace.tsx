"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { BrandLogo } from "@/app/components/brand-logo";
import { FeedbackToast } from "@/app/components/feedback";
import { Pagination, TABLE_PAGE_SIZE } from "@/app/components/pagination";
import { TableAction } from "@/app/components/table-action";
import { LogoutButton } from "@/app/dashboard/logout-button";
import { apiErrorMessage } from "@/lib/client/api-error";
import {
  canRoleViewModule,
  MODULES,
  PERMISSION_ACTIONS,
  canRolePerformModuleAction,
  type ModuleKey,
  type PermissionAction,
} from "@/lib/server/module-access";

type RoleRecord = {
  id: number;
  systemKey: string | null;
  name: string;
  description: string;
  baseRole: "admin" | "leader" | "member";
  isSystem: boolean;
  isActive: boolean;
  userCount: number;
  permissionCount: number;
};
type Permission = {
  roleId: number;
  moduleKey: ModuleKey;
  action: PermissionAction;
  allowed: boolean;
};
type Draft = { name: string; description: string; baseRole: "leader" | "member" };
const blank: Draft = { name: "", description: "", baseRole: "leader" };

export function RolesWorkspace({ displayName }: { displayName: string }) {
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<RoleRecord | null>(null);
  const [draft, setDraft] = useState(blank);
  const [matrix, setMatrix] = useState<Record<string, boolean>>({});
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);
  const [permissionPage, setPermissionPage] = useState(1);
  const permissionRows = MODULES.flatMap((module) =>
    PERMISSION_ACTIONS.map((action) => ({ module, action })),
  );
  const permissionPageCount = Math.max(1, Math.ceil(permissionRows.length / TABLE_PAGE_SIZE));
  const currentPermissionPage = Math.min(permissionPage, permissionPageCount);
  const pagePermissionRows = permissionRows.slice(
    (currentPermissionPage - 1) * TABLE_PAGE_SIZE,
    currentPermissionPage * TABLE_PAGE_SIZE,
  );
  const currentPage = Math.min(page, Math.max(1, Math.ceil(roles.length / TABLE_PAGE_SIZE)));
  const pageRoles = roles.slice((currentPage - 1) * TABLE_PAGE_SIZE, currentPage * TABLE_PAGE_SIZE);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/roles", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not load roles."));
      setRoles(data.roles);
      setPermissions(data.permissions);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load roles.");
    }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  function openRole(role: RoleRecord) {
    setPermissionPage(1);
    setSelected(role);
    const next: Record<string, boolean> = {};
    for (const moduleItem of MODULES)
      for (const action of PERMISSION_ACTIONS) {
        next[`${moduleItem.key}:${action}`] =
          permissions.find(
            (item) =>
              item.roleId === role.id &&
              item.moduleKey === moduleItem.key &&
              item.action === action,
          )?.allowed ?? false;
      }
    setMatrix(next);
  }

  async function createRole(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not create role."));
      setCreating(false);
      setDraft(blank);
      setNotice("Role created. Review its permissions before assigning it to accounts.");
      const refreshResponse = await fetch("/api/admin/roles", { cache: "no-store" });
      const refreshData = await refreshResponse.json();
      if (!refreshResponse.ok)
        throw new Error(
          apiErrorMessage(refreshData, "Role created, but its permissions could not be loaded."),
        );
      setRoles(refreshData.roles);
      setPermissions(refreshData.permissions);
      const createdRole = refreshData.roles.find((role: RoleRecord) => role.id === data.role.id);
      if (createdRole) openRoleFromPermissions(createdRole, refreshData.permissions);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create role.");
    } finally {
      setBusy(false);
    }
  }

  function openRoleFromPermissions(role: RoleRecord, rows: Permission[]) {
    setPermissionPage(1);
    setSelected(role);
    const next: Record<string, boolean> = {};
    for (const moduleItem of MODULES) {
      for (const action of PERMISSION_ACTIONS) {
        next[`${moduleItem.key}:${action}`] =
          rows.find(
            (item) =>
              item.roleId === role.id &&
              item.moduleKey === moduleItem.key &&
              item.action === action,
          )?.allowed ?? false;
      }
    }
    setMatrix(next);
  }

  async function savePermissions(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError("");
    try {
      const body = {
        name: selected.name,
        description: selected.description,
        ...(selected.userCount === 0 ? { isActive: selected.isActive } : {}),
        permissions: MODULES.flatMap((module) =>
          PERMISSION_ACTIONS.map((action) => ({
            moduleKey: module.key,
            action,
            allowed: matrix[`${module.key}:${action}`] ?? false,
          })),
        ),
      };
      const response = await fetch(`/api/admin/roles/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not save role permissions."));
      setSelected(null);
      setNotice(`Permissions saved for ${selected.name}.`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save role permissions.");
    } finally {
      setBusy(false);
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
              <span className="block text-xs text-stone-500">Roles and permissions</span>
            </span>
          </Link>
          <div className="flex items-center gap-4">
            <span className="hidden text-sm sm:inline">{displayName} · Admin</span>
            <LogoutButton />
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-6 py-9 sm:px-10">
        <Link href="/admin/users" className="text-sm text-emerald-800 hover:underline">
          ← Accounts & roles
        </Link>
        <div className="mt-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-800">
              Access control
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Roles and access</h1>
            <p className="mt-2 text-sm text-stone-500">
              Named profiles combine a base role with explicit module permissions.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            + Create role
          </button>
        </div>
        <section className="mt-6 overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm">
          <div className="border-b border-stone-200 px-4 py-3">
            <h2 className="font-semibold">Role catalog</h2>
            <p className="text-sm text-stone-500">
              {permissions.filter((item) => item.allowed).length} available permission grants across{" "}
              {roles.length} roles
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-stone-50">
                <tr className="border-b border-stone-200 text-stone-700">
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3">Users</th>
                  <th className="px-4 py-3">Permissions</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="sticky right-0 bg-stone-50 px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {pageRoles.map((role, index) => (
                  <tr
                    key={role.id}
                    className={`border-b border-stone-100 last:border-0 ${index % 2 ? "bg-stone-50/70" : "bg-white"}`}
                  >
                    <td className="px-4 py-3">
                      <strong>{role.name}</strong>
                      {role.isSystem && (
                        <span className="ml-2 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] uppercase text-stone-600">
                          System
                        </span>
                      )}
                      <span className="block text-xs text-stone-500">Base: {role.baseRole}</span>
                    </td>
                    <td className="px-4 py-3">{role.description || "—"}</td>
                    <td className="px-4 py-3">{role.userCount}</td>
                    <td className="px-4 py-3">{role.permissionCount}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-md px-2 py-1 text-xs font-semibold ${role.isActive ? "bg-emerald-100 text-emerald-800" : "bg-stone-200 text-stone-600"}`}
                      >
                        {role.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="sticky right-0 bg-white px-4 py-3 text-right">
                      <div className="flex justify-end">
                        <TableAction
                          icon="access"
                          label={`Manage access for ${role.name}`}
                          onClick={() => openRole(role)}
                          tone="blue"
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            currentPage={currentPage}
            totalItems={roles.length}
            onPageChange={setPage}
            itemLabel="roles"
          />
        </section>
      </div>
      {(selected || creating) && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-stone-950/50 p-3 sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy) {
              setSelected(null);
              setCreating(false);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            className="max-h-[92dvh] w-full max-w-5xl overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between border-b border-stone-200 p-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800">
                  Role access
                </p>
                <h2 className="mt-1 text-xl font-semibold">
                  {creating ? "Create role" : `Manage ${selected?.name}`}
                </h2>
                <p className="mt-1 text-sm text-stone-500">
                  Role grants are bounded by the account’s base role and existing route protections.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setSelected(null);
                  setCreating(false);
                }}
                className="rounded-lg px-3 py-2 text-sm text-stone-600 hover:bg-stone-100"
              >
                Close
              </button>
            </div>
            {creating ? (
              <form onSubmit={createRole} className="space-y-4 p-5">
                <label className="block text-sm font-medium">
                  Role name
                  <input
                    required
                    minLength={2}
                    maxLength={80}
                    value={draft.name}
                    onChange={(event) =>
                      setDraft({ ...draft, name: event.target.value.toUpperCase() })
                    }
                    className="mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2.5"
                  />
                </label>
                <label className="block text-sm font-medium">
                  Description
                  <textarea
                    maxLength={500}
                    value={draft.description}
                    onChange={(event) =>
                      setDraft({ ...draft, description: event.target.value.toUpperCase() })
                    }
                    className="mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2.5"
                  />
                </label>
                <label className="block text-sm font-medium">
                  Start from base role
                  <select
                    value={draft.baseRole}
                    onChange={(event) =>
                      setDraft({ ...draft, baseRole: event.target.value as Draft["baseRole"] })
                    }
                    className="mt-1 block w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5"
                  >
                    <option value="leader">Leader</option>
                    <option value="member">Member</option>
                  </select>
                </label>
                <p className="text-xs text-stone-500">
                  The new role copies the base role’s current permission defaults. You can customize
                  its matrix next.
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setCreating(false)}
                    className="rounded-lg border border-stone-200 px-4 py-2"
                  >
                    Cancel
                  </button>
                  <button
                    disabled={busy}
                    className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white disabled:opacity-50"
                  >
                    {busy ? "Creating..." : "Create role"}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={savePermissions}>
                {!selected?.isSystem && selected && (
                  <div className="grid gap-3 border-b border-stone-200 p-4 sm:grid-cols-[1fr_2fr_auto]">
                    <label className="text-sm font-medium">
                      Role name
                      <input
                        required
                        minLength={2}
                        maxLength={80}
                        value={selected.name}
                        onChange={(event) =>
                          setSelected({ ...selected, name: event.target.value.toUpperCase() })
                        }
                        className="mt-1 block w-full rounded-md border border-stone-200 px-3 py-2"
                      />
                    </label>
                    <label className="text-sm font-medium">
                      Description
                      <input
                        maxLength={500}
                        value={selected.description}
                        onChange={(event) =>
                          setSelected({
                            ...selected,
                            description: event.target.value.toUpperCase(),
                          })
                        }
                        className="mt-1 block w-full rounded-md border border-stone-200 px-3 py-2"
                      />
                    </label>
                    {selected.userCount === 0 && (
                      <label className="text-sm font-medium">
                        Status
                        <select
                          value={selected.isActive ? "active" : "inactive"}
                          onChange={(event) =>
                            setSelected({ ...selected, isActive: event.target.value === "active" })
                          }
                          className="mt-1 block w-full rounded-md border border-stone-200 bg-white px-3 py-2"
                        >
                          <option value="active">Active</option>
                          <option value="inactive">Inactive</option>
                        </select>
                      </label>
                    )}
                  </div>
                )}
                <div className="max-h-[65dvh] overflow-auto">
                  <table className="w-full min-w-[720px] text-left text-sm">
                    <thead className="sticky top-0 bg-stone-50">
                      <tr>
                        <th className="px-4 py-3">Permission</th>
                        <th className="px-3 py-3">Role access</th>
                        <th className="px-3 py-3">Effective access</th>
                        <th className="px-4 py-3">Role grant</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagePermissionRows.map(({ module, action }) => {
                        const allowed = matrix[`${module.key}:${action}`] ?? false;
                        const hardAllowed =
                          action === "view"
                            ? canRoleViewModule(selected?.baseRole ?? "member", module.key)
                            : canRolePerformModuleAction(
                                selected?.baseRole ?? "member",
                                module.key,
                                action,
                              );
                        return (
                          <tr key={`${module.key}:${action}`} className="border-t border-stone-200">
                            <td className="px-4 py-3">
                              <strong className="block capitalize">
                                {action} {module.label}
                              </strong>
                              <span className="text-xs text-stone-500">
                                {module.label} ·{" "}
                                {action === "view"
                                  ? "View records and lists."
                                  : `${action} records in this module.`}
                              </span>
                            </td>
                            <td className="px-3 py-3">
                              {hardAllowed ? "Grantable" : "Not granted"}
                            </td>
                            <td className="px-3 py-3">
                              <span
                                className={`rounded-md px-2 py-1 text-xs font-semibold ${allowed && hardAllowed ? "bg-emerald-100 text-emerald-800" : "bg-stone-200 text-stone-600"}`}
                              >
                                {allowed && hardAllowed ? "Allowed" : "Denied"}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <select
                                aria-label={`${action} ${module.label}`}
                                disabled={selected?.isSystem || !hardAllowed}
                                value={allowed ? "allow" : "deny"}
                                onChange={(event) =>
                                  setMatrix((current) => ({
                                    ...current,
                                    [`${module.key}:${action}`]: event.target.value === "allow",
                                  }))
                                }
                                className="w-full rounded-md border border-stone-200 bg-white px-2 py-2 disabled:bg-stone-100"
                              >
                                <option value="allow">Allowed</option>
                                <option value="deny">Denied</option>
                              </select>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  currentPage={currentPermissionPage}
                  totalItems={permissionRows.length}
                  onPageChange={setPermissionPage}
                  itemLabel="permissions"
                />
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 p-4">
                  <p className="text-xs text-stone-500">
                    System roles are fixed. Custom role grants never bypass underlying role checks.
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setSelected(null)}
                      className="rounded-lg border border-stone-200 px-4 py-2"
                    >
                      Close
                    </button>
                    {!selected?.isSystem && (
                      <button
                        disabled={busy}
                        className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white disabled:opacity-50"
                      >
                        {busy ? "Saving..." : "Save permissions"}
                      </button>
                    )}
                  </div>
                </div>
              </form>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
