import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { roleCreateSchema } from "@/lib/validation/access-role";

interface RoleRow extends RowDataPacket {
  id: number;
  system_key: string | null;
  name: string;
  description: string;
  base_role: "admin" | "leader" | "member";
  is_system: number;
  is_active: number;
  user_count: number;
  permission_count: number;
}

export async function GET() {
  const auth = await requireSession(["admin"], "accounts");
  if ("response" in auth) return auth.response;
  try {
    const [roles] = await db.execute<RoleRow[]>(
      `SELECT access_role.id, access_role.system_key, access_role.name, access_role.description,
        access_role.base_role, access_role.is_system, access_role.is_active,
        COUNT(DISTINCT users.id) AS user_count,
        SUM(CASE WHEN role_permission.is_allowed = 1 THEN 1 ELSE 0 END) AS permission_count
       FROM access_roles AS access_role
       LEFT JOIN users ON users.access_role_id = access_role.id
       LEFT JOIN role_module_permissions AS role_permission
         ON role_permission.role_id = access_role.id
       GROUP BY access_role.id
       ORDER BY access_role.is_system DESC, access_role.updated_at DESC, access_role.id DESC`,
    );
    const [permissions] = await db.execute<
      (RowDataPacket & {
        role_id: number;
        module_key: string;
        permission_key: string;
        is_allowed: number;
      })[]
    >(
      "SELECT role_id, module_key, permission_key, is_allowed FROM role_module_permissions ORDER BY module_key, permission_key",
    );
    return jsonOk({
      roles: roles.map((role) => ({
        id: role.id,
        systemKey: role.system_key,
        name: role.name,
        description: role.description,
        baseRole: role.base_role,
        isSystem: Boolean(role.is_system),
        isActive: Boolean(role.is_active),
        userCount: role.user_count,
        permissionCount: role.permission_count,
      })),
      permissions: permissions.map((permission) => ({
        roleId: permission.role_id,
        moduleKey: permission.module_key,
        action: permission.permission_key,
        allowed: Boolean(permission.is_allowed),
      })),
    });
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function POST(request: Request) {
  const auth = await requireSession(["admin"], "accounts", "create");
  if ("response" in auth) return auth.response;
  const parsed = await parseJson(request, roleCreateSchema);
  if (!parsed.success) return parsed.response;

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [result] = await connection.execute<ResultSetHeader>(
      `INSERT INTO access_roles (name, description, base_role, is_system, is_active)
       VALUES (?, ?, ?, 0, 1)`,
      [parsed.data.name, parsed.data.description, parsed.data.baseRole],
    );
    await connection.execute(
      `INSERT INTO role_module_permissions (role_id, module_key, permission_key, is_allowed)
       SELECT ?, module_key, permission_key, is_allowed
       FROM role_module_permissions
       WHERE role_id = (SELECT id FROM access_roles WHERE system_key = ? LIMIT 1)`,
      [result.insertId, parsed.data.baseRole],
    );
    await connection.commit();
    return jsonOk(
      {
        role: {
          id: result.insertId,
          name: parsed.data.name,
          description: parsed.data.description,
          baseRole: parsed.data.baseRole,
          isSystem: false,
          isActive: true,
          userCount: 0,
          permissionCount: 0,
        },
      },
      201,
    );
  } catch (error) {
    await connection.rollback();
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ER_DUP_ENTRY"
    ) {
      return jsonError("access_role_name_exists", 409);
    }
    return jsonError("internal_error", 500);
  } finally {
    connection.release();
  }
}
