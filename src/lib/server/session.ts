import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { ROLES, type Role } from "@/lib/domain";
import { jsonError } from "@/lib/server/http";
import {
  getEffectiveModules,
  getEffectiveModuleActions,
  hasModuleAccess,
  hasModuleActionAccess,
  isModuleKey,
  type ModuleAction,
  type EffectiveModuleActions,
  type ModuleActionOverrides,
  type ModuleKey,
  type ModuleOverrides,
  type RolePermissionOverrides,
} from "@/lib/server/module-access";

export const SESSION_COOKIE = "chms_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

export interface SessionUser {
  id: number;
  email: string | null;
  displayName: string;
  role: Role;
  accessRoleId: number;
  accessRoleName: string;
  moduleOverrides: ModuleOverrides;
  moduleActionOverrides: ModuleActionOverrides;
}

interface SessionUserRow extends RowDataPacket {
  id: number;
  email: string | null;
  display_name: string;
  role: string;
  access_role_id: number;
  access_role_name: string;
}

interface SessionPermissionRow extends RowDataPacket {
  permission_type: "role" | "module" | "action";
  module_key: string;
  action_key: string;
  is_allowed: number;
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function issueSession(userId: number): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(token);

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [users] = await connection.execute<(RowDataPacket & { is_active: number })[]>(
      "SELECT is_active FROM users WHERE id = ? LIMIT 1 FOR UPDATE",
      [userId],
    );
    if (!users[0] || !users[0].is_active) {
      await connection.rollback();
      throw new Error("Account is no longer active.");
    }
    await connection.execute("DELETE FROM sessions WHERE user_id = ?", [userId]);
    await connection.execute(
      `INSERT INTO sessions (user_id, token_hash, expires_at)
       VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL ${SESSION_MAX_AGE_SECONDS} SECOND))`,
      [userId, tokenHash],
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;

  try {
    if (token && /^[A-Za-z0-9_-]{43}$/.test(token)) {
      await db.execute("DELETE FROM sessions WHERE token_hash = ?", [hashSessionToken(token)]);
    }
  } finally {
    cookieStore.set(SESSION_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
  }
}

export async function readSession(): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;

  const [rows] = await db.execute<SessionUserRow[]>(
    `SELECT u.id, u.email, u.display_name, u.role,
       access_role.id AS access_role_id, access_role.name AS access_role_name
     FROM sessions AS s
     INNER JOIN users AS u ON u.id = s.user_id
     INNER JOIN access_roles AS access_role
       ON access_role.id = u.access_role_id AND access_role.is_active = 1
     WHERE s.token_hash = ?
       AND s.expires_at > UTC_TIMESTAMP(3)
       AND u.is_active = 1
     LIMIT 1`,
    [hashSessionToken(token)],
  );

  const user = rows[0];
  if (!user || !ROLES.includes(user.role as Role)) return null;

  const role = user.role as Role;
  const rolePermissions: RolePermissionOverrides = {};
  const moduleOverrides: ModuleOverrides = {};
  const moduleActionOverrides: ModuleActionOverrides = {};
  const [permissionRows] = await db.execute<SessionPermissionRow[]>(
    `SELECT 'role' AS permission_type, module_key, permission_key AS action_key, is_allowed
       FROM role_module_permissions
       WHERE role_id = ?
     UNION ALL
     SELECT 'module' AS permission_type, module_key, 'view' AS action_key, is_allowed
       FROM user_module_permissions
       WHERE user_id = ?
     UNION ALL
     SELECT 'action' AS permission_type, module_key, action_key, is_allowed
       FROM user_module_action_permissions
       WHERE user_id = ?`,
    [user.access_role_id, user.id, user.id],
  );
  for (const permission of permissionRows) {
    if (!isModuleKey(permission.module_key)) continue;
    if (permission.permission_type === "role") {
      if (!["view", "create", "update", "delete"].includes(permission.action_key)) continue;
      const modulePermissions = rolePermissions[permission.module_key] ?? {};
      modulePermissions[permission.action_key as "view" | ModuleAction] = Boolean(
        permission.is_allowed,
      );
      rolePermissions[permission.module_key] = modulePermissions;
      continue;
    }
    if (permission.permission_type === "module") {
      moduleOverrides[permission.module_key] = Boolean(permission.is_allowed);
      continue;
    }
    if (!["create", "update", "delete"].includes(permission.action_key)) continue;
    const actions = moduleActionOverrides[permission.module_key] ?? {};
    actions[permission.action_key as ModuleAction] = Boolean(permission.is_allowed);
    moduleActionOverrides[permission.module_key] = actions;
  }

  for (const moduleKey of [
    "members",
    "attendance",
    "sunday_school",
    "ministries",
    "events",
    "invitations",
    "invite_registrations",
    "prayers",
    "storage",
    "accounts",
  ] as const) {
    moduleOverrides[moduleKey] ??= rolePermissions[moduleKey]?.view;
    const actions = moduleActionOverrides[moduleKey] ?? {};
    for (const action of ["create", "update", "delete"] as const) {
      actions[action] ??= rolePermissions[moduleKey]?.[action];
    }
    moduleActionOverrides[moduleKey] = actions;
  }

  return {
    id: user.id,
    email: user.email,
    displayName: user.display_name,
    role,
    accessRoleId: user.access_role_id,
    accessRoleName: user.access_role_name,
    moduleOverrides,
    moduleActionOverrides,
  };
}

export async function requireSession(
  allowedRoles?: readonly Role[],
  requiredModule?: ModuleKey,
  requiredAction?: ModuleAction,
): Promise<{ user: SessionUser } | { response: Response }> {
  try {
    const user = await readSession();
    if (!user) return { response: jsonError("unauthorized", 401) };
    if (allowedRoles && !allowedRoles.includes(user.role)) {
      return { response: jsonError("forbidden", 403) };
    }
    if (requiredModule && !hasModuleAccess(user.role, user.moduleOverrides, requiredModule)) {
      return { response: jsonError("forbidden", 403) };
    }
    if (
      requiredModule &&
      requiredAction &&
      !hasModuleActionAccess(
        user.role,
        user.moduleOverrides,
        user.moduleActionOverrides,
        requiredModule,
        requiredAction,
      )
    ) {
      return { response: jsonError("forbidden", 403) };
    }
    return { user };
  } catch {
    return { response: jsonError("internal_error", 500) };
  }
}

export function getSessionModuleAccess(user: SessionUser): ModuleKey[] {
  return getEffectiveModules(user.role, user.moduleOverrides);
}

export function getSessionModuleActions(user: SessionUser): EffectiveModuleActions {
  return getEffectiveModuleActions(user.role, user.moduleOverrides, user.moduleActionOverrides);
}
