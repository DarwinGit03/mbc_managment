import bcrypt from "bcryptjs";
import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import {
  canRoleViewModule,
  canRolePerformModuleAction,
  getEffectiveModuleActions,
  getEffectiveModules,
  isModuleKey,
  type ModuleAction,
  type ModuleActionOverrides,
  type ModuleOverrides,
} from "@/lib/server/module-access";
import { requireSession } from "@/lib/server/session";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { userUpdateSchema } from "@/lib/validation/user";

type RouteContext = { params: Promise<{ id: string }> };
interface UserRow extends RowDataPacket {
  id: number;
  email: string | null;
  username: string;
  member_id: number | null;
  display_name: string;
  role: "admin" | "leader" | "member";
  access_role_id: number;
  access_role_name: string;
  is_active: number;
}
interface RoleCountRow extends RowDataPacket {
  total: number;
}
interface ModulePermissionRow extends RowDataPacket {
  module_key: string;
  is_allowed: number;
}
interface ModuleActionPermissionRow extends RowDataPacket {
  module_key: string;
  action_key: string;
  is_allowed: number;
}
interface RolePermissionRow extends RowDataPacket {
  module_key: string;
  permission_key: string;
  is_allowed: number;
}

function validId(raw: string): number | null {
  if (!/^[1-9]\d*$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : null;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSession(["admin"], "accounts", "update");
  if ("response" in auth) return auth.response;
  const id = validId((await context.params).id);
  if (!id) return jsonError("not_found", 404);
  const parsed = await parseJson(request, userUpdateSchema);
  if (!parsed.success) return parsed.response;
  if (
    id === auth.user.id &&
    (parsed.data.accessRoleId !== undefined ||
      parsed.data.isActive === false ||
      parsed.data.moduleOverrides !== undefined ||
      parsed.data.moduleActionOverrides !== undefined)
  ) {
    return jsonError("cannot_change_own_access", 403);
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [currentRows] = await connection.execute<
      (RowDataPacket & {
        role: "admin" | "leader" | "member";
        access_role_id: number;
        is_active: number;
      })[]
    >("SELECT role, access_role_id, is_active FROM users WHERE id = ? LIMIT 1 FOR UPDATE", [id]);
    const current = currentRows[0];
    if (!current) {
      await connection.rollback();
      return jsonError("not_found", 404);
    }

    if (
      parsed.data.accessRoleId !== undefined &&
      (parsed.data.moduleOverrides !== undefined || parsed.data.moduleActionOverrides !== undefined)
    ) {
      await connection.rollback();
      return jsonError("role_change_resets_overrides", 400);
    }

    let assignedAccessRole:
      { id: number; name: string; base_role: "admin" | "leader" | "member" } | undefined;
    if (parsed.data.accessRoleId !== undefined) {
      const [roleRows] = await connection.execute<
        (RowDataPacket & {
          id: number;
          name: string;
          base_role: "admin" | "leader" | "member";
          is_active: number;
        })[]
      >("SELECT id, name, base_role, is_active FROM access_roles WHERE id = ? LIMIT 1", [
        parsed.data.accessRoleId,
      ]);
      if (!roleRows[0] || !roleRows[0].is_active) {
        await connection.rollback();
        return jsonError("access_role_not_found", 400);
      }
      assignedAccessRole = roleRows[0];
    }

    const nextRole = assignedAccessRole?.base_role ?? current.role;
    const removingAdmin =
      current.role === "admin" &&
      current.is_active === 1 &&
      ((assignedAccessRole !== undefined && nextRole !== "admin") ||
        parsed.data.isActive === false);
    if (removingAdmin) {
      const [counts] = await connection.execute<RoleCountRow[]>(
        "SELECT COUNT(*) AS total FROM users WHERE role = 'admin' AND is_active = 1",
      );
      if ((counts[0]?.total ?? 0) <= 1) {
        await connection.rollback();
        return jsonError("last_active_admin", 409);
      }
    }

    const columns = { displayName: "display_name", isActive: "is_active" } as const;
    const sets: string[] = [];
    const values: (string | number)[] = [];
    for (const [field, column] of Object.entries(columns)) {
      if (Object.hasOwn(parsed.data, field)) {
        sets.push(`${column} = ?`);
        const value = parsed.data[field as keyof typeof parsed.data];
        values.push(field === "isActive" ? (value ? 1 : 0) : (value as string));
      }
    }
    if (parsed.data.username !== undefined) {
      sets.push("username = ?");
      values.push(parsed.data.username.toLowerCase());
    }
    if (parsed.data.password !== undefined) {
      sets.push("password_hash = ?");
      values.push(await bcrypt.hash(parsed.data.password, 8));
    }
    if (assignedAccessRole && assignedAccessRole.id !== current.access_role_id) {
      sets.push("role = ?", "access_role_id = ?");
      values.push(assignedAccessRole.base_role, assignedAccessRole.id);
    }
    if (sets.length) {
      values.push(id);
      await connection.execute(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`, values);
    }

    if (assignedAccessRole && assignedAccessRole.id !== current.access_role_id) {
      await connection.execute("DELETE FROM user_module_permissions WHERE user_id = ?", [id]);
      await connection.execute("DELETE FROM user_module_action_permissions WHERE user_id = ?", [
        id,
      ]);
    } else {
      if (parsed.data.moduleOverrides !== undefined) {
        await connection.execute("DELETE FROM user_module_permissions WHERE user_id = ?", [id]);
      }
      if (parsed.data.moduleActionOverrides !== undefined) {
        await connection.execute("DELETE FROM user_module_action_permissions WHERE user_id = ?", [
          id,
        ]);
      }
      if (nextRole !== "admin" && parsed.data.moduleOverrides !== undefined) {
        for (const override of parsed.data.moduleOverrides) {
          if (override.allowed === null || override.moduleKey === "accounts") continue;
          if (override.allowed && !canRoleViewModule(nextRole, override.moduleKey)) {
            await connection.rollback();
            return jsonError("role_module_restricted", 400);
          }
          await connection.execute(
            "INSERT INTO user_module_permissions (user_id, module_key, is_allowed) VALUES (?, ?, ?)",
            [id, override.moduleKey, override.allowed ? 1 : 0],
          );
        }
      }
      if (nextRole !== "admin" && parsed.data.moduleActionOverrides !== undefined) {
        for (const override of parsed.data.moduleActionOverrides) {
          if (override.allowed === null || override.moduleKey === "accounts") continue;
          if (
            override.allowed &&
            !canRolePerformModuleAction(nextRole, override.moduleKey, override.action)
          ) {
            await connection.rollback();
            return jsonError("role_action_restricted", 400);
          }
          await connection.execute(
            `INSERT INTO user_module_action_permissions
              (user_id, module_key, action_key, is_allowed)
             VALUES (?, ?, ?, ?)`,
            [id, override.moduleKey, override.action, override.allowed ? 1 : 0],
          );
        }
      }
    }

    const [users] = await connection.execute<UserRow[]>(
      `SELECT users.id, users.email, users.username, users.member_id, users.display_name,
        users.role, users.is_active, users.access_role_id,
        access_roles.name AS access_role_name
       FROM users INNER JOIN access_roles ON access_roles.id = users.access_role_id
       WHERE users.id = ? LIMIT 1`,
      [id],
    );
    const user = users[0];
    if (!user) {
      await connection.rollback();
      return jsonError("not_found", 404);
    }
    const [permissionRows] = await connection.execute<ModulePermissionRow[]>(
      "SELECT module_key, is_allowed FROM user_module_permissions WHERE user_id = ?",
      [id],
    );
    const moduleOverrides: ModuleOverrides = {};
    for (const permission of permissionRows) {
      if (isModuleKey(permission.module_key)) {
        moduleOverrides[permission.module_key] = Boolean(permission.is_allowed);
      }
    }
    const [actionPermissionRows] = await connection.execute<ModuleActionPermissionRow[]>(
      "SELECT module_key, action_key, is_allowed FROM user_module_action_permissions WHERE user_id = ?",
      [id],
    );
    const moduleActionOverrides: ModuleActionOverrides = {};
    for (const permission of actionPermissionRows) {
      if (!isModuleKey(permission.module_key)) continue;
      if (!["create", "update", "delete"].includes(permission.action_key)) continue;
      const actions = moduleActionOverrides[permission.module_key] ?? {};
      actions[permission.action_key as ModuleAction] = Boolean(permission.is_allowed);
      moduleActionOverrides[permission.module_key] = actions;
    }
    const [rolePermissionRows] = await connection.execute<RolePermissionRow[]>(
      "SELECT module_key, permission_key, is_allowed FROM role_module_permissions WHERE role_id = ?",
      [user.access_role_id],
    );
    const rolePermissions: import("@/lib/server/module-access").RolePermissionOverrides = {};
    for (const permission of rolePermissionRows) {
      if (!isModuleKey(permission.module_key)) continue;
      if (!["view", "create", "update", "delete"].includes(permission.permission_key)) continue;
      const modulePermissions = rolePermissions[permission.module_key] ?? {};
      modulePermissions[permission.permission_key as "view" | ModuleAction] = Boolean(
        permission.is_allowed,
      );
      rolePermissions[permission.module_key] = modulePermissions;
    }
    await connection.commit();
    return jsonOk({
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        memberId: user.member_id,
        displayName: user.display_name,
        role: user.role,
        accessRoleId: user.access_role_id,
        accessRoleName: user.access_role_name,
        isActive: Boolean(user.is_active),
        moduleOverrides,
        moduleActionOverrides,
        rolePermissions,
        moduleAccess: getEffectiveModules(user.role, moduleOverrides, rolePermissions),
        moduleActions: getEffectiveModuleActions(
          user.role,
          moduleOverrides,
          moduleActionOverrides,
          rolePermissions,
        ),
      },
    });
  } catch (error) {
    await connection.rollback();
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ER_DUP_ENTRY"
    )
      return jsonError("account_already_exists", 409);
    return jsonError("internal_error", 500);
  } finally {
    connection.release();
  }
}
