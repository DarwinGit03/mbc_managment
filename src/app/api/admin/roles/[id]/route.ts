import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { canRolePerformModuleAction, canRoleViewModule } from "@/lib/server/module-access";
import { requireSession } from "@/lib/server/session";
import { roleUpdateSchema } from "@/lib/validation/access-role";

type RouteContext = { params: Promise<{ id: string }> };

function validId(value: string): number | null {
  if (!/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSession(["admin"], "accounts", "update");
  if ("response" in auth) return auth.response;
  const id = validId((await context.params).id);
  if (!id) return jsonError("access_role_not_found", 404);
  const parsed = await parseJson(request, roleUpdateSchema);
  if (!parsed.success) return parsed.response;

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [roleRows] = await connection.execute<
      (RowDataPacket & {
        base_role: "admin" | "leader" | "member";
        is_system: number;
      })[]
    >("SELECT base_role, is_system FROM access_roles WHERE id = ? FOR UPDATE", [id]);
    const role = roleRows[0];
    if (!role) {
      await connection.rollback();
      return jsonError("access_role_not_found", 404);
    }
    if (role.is_system) {
      await connection.rollback();
      return jsonError("system_role_immutable", 409);
    }

    if (parsed.data.isActive === false) {
      const [users] = await connection.execute<(RowDataPacket & { total: number })[]>(
        "SELECT COUNT(*) AS total FROM users WHERE access_role_id = ?",
        [id],
      );
      if ((users[0]?.total ?? 0) > 0) {
        await connection.rollback();
        return jsonError("access_role_in_use", 409);
      }
    }

    if (parsed.data.permissions) {
      for (const permission of parsed.data.permissions) {
        if (
          permission.action === "view" &&
          permission.allowed &&
          !canRoleViewModule(role.base_role, permission.moduleKey)
        ) {
          await connection.rollback();
          return jsonError("role_permission_restricted", 400);
        }
        if (
          permission.action !== "view" &&
          permission.allowed &&
          !canRolePerformModuleAction(role.base_role, permission.moduleKey, permission.action)
        ) {
          await connection.rollback();
          return jsonError("role_permission_restricted", 400);
        }
      }
    }

    const updates: string[] = [];
    const values: (string | number)[] = [];
    if (parsed.data.name !== undefined) {
      updates.push("name = ?");
      values.push(parsed.data.name);
    }
    if (parsed.data.description !== undefined) {
      updates.push("description = ?");
      values.push(parsed.data.description);
    }
    if (parsed.data.isActive !== undefined) {
      updates.push("is_active = ?");
      values.push(parsed.data.isActive ? 1 : 0);
    }
    if (updates.length) {
      values.push(id);
      await connection.execute(
        `UPDATE access_roles SET ${updates.join(", ")} WHERE id = ?`,
        values,
      );
    }
    if (parsed.data.permissions) {
      await connection.execute("DELETE FROM role_module_permissions WHERE role_id = ?", [id]);
      for (const permission of parsed.data.permissions) {
        await connection.execute(
          `INSERT INTO role_module_permissions
            (role_id, module_key, permission_key, is_allowed)
           VALUES (?, ?, ?, ?)`,
          [id, permission.moduleKey, permission.action, permission.allowed ? 1 : 0],
        );
      }
    }
    await connection.commit();
    return jsonOk({ updated: true });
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
