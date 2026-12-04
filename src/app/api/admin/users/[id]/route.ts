import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/server/session";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { userUpdateSchema } from "@/lib/validation/user";

type RouteContext = { params: Promise<{ id: string }> };
interface RoleCountRow extends RowDataPacket {
  total: number;
}
function validId(raw: string): number | null {
  if (!/^[1-9]\d*$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : null;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSession(["admin"]);
  if ("response" in auth) return auth.response;
  const id = validId((await context.params).id);
  if (!id) return jsonError("not_found", 404);
  const parsed = await parseJson(request, userUpdateSchema);
  if (!parsed.success) return parsed.response;
  try {
    const [currentRows] = await db.execute<(RowDataPacket & { role: string; is_active: number })[]>(
      "SELECT role, is_active FROM users WHERE id = ? LIMIT 1",
      [id],
    );
    const current = currentRows[0];
    if (!current) return jsonError("not_found", 404);
    const removingAdmin =
      current.role === "admin" &&
      current.is_active === 1 &&
      ((parsed.data.role !== undefined && parsed.data.role !== "admin") ||
        parsed.data.isActive === false);
    if (removingAdmin) {
      const [counts] = await db.execute<RoleCountRow[]>(
        "SELECT COUNT(*) AS total FROM users WHERE role = 'admin' AND is_active = 1",
      );
      if ((counts[0]?.total ?? 0) <= 1) return jsonError("last_active_admin", 409);
    }
    const columns = { displayName: "display_name", role: "role", isActive: "is_active" } as const;
    const sets: string[] = [];
    const values: (string | number)[] = [];
    for (const [field, column] of Object.entries(columns)) {
      if (Object.hasOwn(parsed.data, field)) {
        sets.push(`${column} = ?`);
        const value = parsed.data[field as keyof typeof parsed.data];
        values.push(field === "isActive" ? (value ? 1 : 0) : (value as string));
      }
    }
    values.push(id);
    const [result] = await db.execute<ResultSetHeader>(
      `UPDATE users SET ${sets.join(", ")} WHERE id = ?`,
      values,
    );
    void result;
    const [users] = await db.execute<
      (RowDataPacket & {
        id: number;
        email: string | null;
        username: string;
        member_id: number | null;
        display_name: string;
        role: string;
        is_active: number;
      })[]
    >(
      "SELECT id, email, username, member_id, display_name, role, is_active FROM users WHERE id = ? LIMIT 1",
      [id],
    );
    const user = users[0];
    return user
      ? jsonOk({
          user: {
            id: user.id,
            email: user.email,
            username: user.username,
            memberId: user.member_id,
            displayName: user.display_name,
            role: user.role,
            isActive: Boolean(user.is_active),
          },
        })
      : jsonError("not_found", 404);
  } catch {
    return jsonError("internal_error", 500);
  }
}
