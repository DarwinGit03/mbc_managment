import bcrypt from "bcryptjs";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/server/session";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { userCreateSchema } from "@/lib/validation/user";
import { canSendMail, sendTemporaryLoginEmail } from "@/lib/server/email";
import {
  getEffectiveModuleActions,
  getEffectiveModules,
  isModuleKey,
  type ModuleAction,
  type ModuleActionOverrides,
  type ModuleOverrides,
} from "@/lib/server/module-access";

interface UserRow extends RowDataPacket {
  id: number;
  email: string | null;
  username: string;
  member_id: number | null;
  display_name: string;
  role: string;
  is_active: number;
  created_at: Date;
  access_role_id: number;
}
interface MemberOption extends RowDataPacket {
  id: number;
  first_name: string;
  last_name: string;
  email: string | null;
  linked_user_id: number | null;
}
interface ModulePermissionRow extends RowDataPacket {
  user_id: number;
  module_key: string;
  is_allowed: number;
}
interface ModuleActionPermissionRow extends RowDataPacket {
  user_id: number;
  module_key: string;
  action_key: string;
  is_allowed: number;
}
interface AccessRoleRow extends RowDataPacket {
  id: number;
  name: string;
  base_role: "admin" | "leader" | "member";
  is_active: number;
}
interface RolePermissionRow extends RowDataPacket {
  role_id: number;
  module_key: string;
  permission_key: string;
  is_allowed: number;
}

export async function GET() {
  const auth = await requireSession(["admin"], "accounts");
  if ("response" in auth) return auth.response;
  try {
    const [[users], [members], [roles], [rolePermissionRows]] = await Promise.all([
      db.execute<UserRow[]>(
        `SELECT users.id, users.email, users.username, users.member_id, users.display_name,
          users.role, users.is_active, users.created_at, users.access_role_id
         FROM users ORDER BY users.updated_at DESC, users.created_at DESC, users.id DESC LIMIT 500`,
      ),
      db.execute<
        MemberOption[]
      >(`SELECT m.id, m.first_name, m.last_name, m.email, u.id AS linked_user_id
        FROM members m LEFT JOIN users u ON u.member_id = m.id
        WHERE m.deleted_at IS NULL
        ORDER BY m.first_name, m.last_name, m.id LIMIT 1000`),
      db.execute<AccessRoleRow[]>(
        "SELECT id, name, base_role, is_active FROM access_roles ORDER BY is_system DESC, name",
      ),
      db.execute<RolePermissionRow[]>(
        "SELECT role_id, module_key, permission_key, is_allowed FROM role_module_permissions",
      ),
    ]);
    const rolesById = new Map(roles.map((role) => [role.id, role]));
    const rolePermissionsById = new Map<number, Record<string, Record<string, boolean>>>();
    for (const permission of rolePermissionRows) {
      const rolePermissions = rolePermissionsById.get(permission.role_id) ?? {};
      const modulePermissions = rolePermissions[permission.module_key] ?? {};
      modulePermissions[permission.permission_key] = Boolean(permission.is_allowed);
      rolePermissions[permission.module_key] = modulePermissions;
      rolePermissionsById.set(permission.role_id, rolePermissions);
    }
    const [permissions] = await db.execute<ModulePermissionRow[]>(
      "SELECT user_id, module_key, is_allowed FROM user_module_permissions",
    );
    const [actionPermissions] = await db.execute<ModuleActionPermissionRow[]>(
      "SELECT user_id, module_key, action_key, is_allowed FROM user_module_action_permissions",
    );
    const overridesByUser = new Map<number, ModuleOverrides>();
    for (const permission of permissions) {
      if (!isModuleKey(permission.module_key)) continue;
      const overrides = overridesByUser.get(permission.user_id) ?? {};
      overrides[permission.module_key] = Boolean(permission.is_allowed);
      overridesByUser.set(permission.user_id, overrides);
    }
    const actionOverridesByUser = new Map<number, ModuleActionOverrides>();
    for (const permission of actionPermissions) {
      if (!isModuleKey(permission.module_key)) continue;
      if (!["create", "update", "delete"].includes(permission.action_key)) continue;
      const actionOverrides = actionOverridesByUser.get(permission.user_id) ?? {};
      const moduleActions = actionOverrides[permission.module_key] ?? {};
      moduleActions[permission.action_key as ModuleAction] = Boolean(permission.is_allowed);
      actionOverrides[permission.module_key] = moduleActions;
      actionOverridesByUser.set(permission.user_id, actionOverrides);
    }
    return jsonOk({
      users: users.map((user) => {
        const moduleOverrides = overridesByUser.get(user.id) ?? {};
        const moduleActionOverrides = actionOverridesByUser.get(user.id) ?? {};
        const role = user.role as "admin" | "leader" | "member";
        const accessRole = rolesById.get(user.access_role_id);
        const rolePermissions = rolePermissionsById.get(user.access_role_id) ?? {};
        return {
          id: user.id,
          email: user.email,
          username: user.username,
          memberId: user.member_id,
          displayName: user.display_name,
          role,
          accessRoleId: user.access_role_id,
          accessRoleName: accessRole?.name ?? role,
          isActive: Boolean(user.is_active),
          createdAt: user.created_at,
          moduleOverrides,
          moduleActionOverrides,
          rolePermissions,
          moduleAccess: getEffectiveModules(role, moduleOverrides, rolePermissions),
          moduleActions: getEffectiveModuleActions(
            role,
            moduleOverrides,
            moduleActionOverrides,
            rolePermissions,
          ),
        };
      }),
      accessRoles: roles
        .filter((role) => Boolean(role.is_active))
        .map((role) => ({
          id: role.id,
          name: role.name,
          baseRole: role.base_role,
        })),
      members: members.map((member) => ({
        id: member.id,
        firstName: member.first_name,
        lastName: member.last_name,
        email: member.email,
        hasAccount: member.linked_user_id !== null,
      })),
    });
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function POST(request: Request) {
  const auth = await requireSession(["admin"], "accounts", "create");
  if ("response" in auth) return auth.response;
  const parsed = await parseJson(request, userCreateSchema);
  if (!parsed.success) return parsed.response;
  try {
    const [accessRoles] = await db.execute<AccessRoleRow[]>(
      "SELECT id, name, base_role, is_active FROM access_roles WHERE id = ? LIMIT 1",
      [parsed.data.accessRoleId],
    );
    const accessRole = accessRoles[0];
    if (!accessRole || !accessRole.is_active) return jsonError("access_role_not_found", 400);
    const [members] = await db.execute<
      (RowDataPacket & { id: number; email: string | null; display_name: string })[]
    >(
      "SELECT id, email, CONCAT(first_name, ' ', last_name) AS display_name FROM members WHERE id = ? AND deleted_at IS NULL LIMIT 1",
      [parsed.data.memberId],
    );
    const member = members[0];
    if (!member) return jsonError("member_not_found", 404);
    const passwordHash = await bcrypt.hash(parsed.data.password, 8);
    const [result] = await db.execute<ResultSetHeader>(
      `INSERT INTO users
        (email, username, member_id, display_name, password_hash, role, access_role_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        member.email,
        parsed.data.username.toLowerCase(),
        member.id,
        member.display_name,
        passwordHash,
        accessRole.base_role,
        accessRole.id,
      ],
    );
    let emailSent = false;
    let emailConfigured = canSendMail();
    if (emailConfigured && member.email) {
      try {
        emailSent = await sendTemporaryLoginEmail({
          to: member.email,
          name: member.display_name,
          username: parsed.data.username.toLowerCase(),
          password: parsed.data.password,
        });
      } catch {
        emailConfigured = false;
      }
    }
    return jsonOk(
      {
        user: {
          id: result.insertId,
          email: member.email,
          username: parsed.data.username.toLowerCase(),
          memberId: member.id,
          displayName: member.display_name,
          role: accessRole.base_role,
          accessRoleId: accessRole.id,
          accessRoleName: accessRole.name,
          isActive: true,
          moduleOverrides: {},
          moduleActionOverrides: {},
          rolePermissions: {},
          moduleAccess: getEffectiveModules(accessRole.base_role),
          moduleActions: getEffectiveModuleActions(accessRole.base_role),
        },
        emailSent,
        emailConfigured,
      },
      201,
    );
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ER_DUP_ENTRY"
    )
      return jsonError("account_already_exists", 409);
    return jsonError("internal_error", 500);
  }
}
