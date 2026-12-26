import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/server/session";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";

const schema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.preprocess(
      (value) => (typeof value === "string" && value.trim() === "" ? null : value),
      z.union([z.string().trim().max(1000), z.null()]).optional(),
    ),
    leaderMemberId: z.number().int().positive().nullable().optional(),
    isActive: z.boolean().optional(),
    memberIds: z.array(z.number().int().positive()).max(1000).optional(),
  })
  .refine((value) => Object.keys(value).length > 0);

type Context = { params: Promise<{ id: string }> };
async function getId(context: Context) {
  const { id } = await context.params;
  return /^[1-9]\d*$/.test(id) ? Number(id) : null;
}

export async function PATCH(request: Request, context: Context) {
  const auth = await requireSession(["admin", "leader"], "ministries", "update");
  if ("response" in auth) return auth.response;
  const id = await getId(context);
  if (!id) return jsonError("not_found", 404);
  const parsed = await parseJson(request, schema);
  if (!parsed.success) return parsed.response;
  if (parsed.data.memberIds && new Set(parsed.data.memberIds).size !== parsed.data.memberIds.length)
    return jsonError("duplicate_members", 400);
  if (parsed.data.leaderMemberId) {
    const [leader] = await db.execute<(RowDataPacket & { id: number })[]>(
      "SELECT id FROM members WHERE id = ? AND deleted_at IS NULL AND status = 'active' LIMIT 1",
      [parsed.data.leaderMemberId],
    );
    if (!leader[0]) return jsonError("active_members_only", 400);
  }
  if (parsed.data.memberIds) {
    const ids = parsed.data.memberIds;
    if (ids.length) {
      const [existing] = await db.execute<(RowDataPacket & { id: number })[]>(
        `SELECT id FROM members WHERE deleted_at IS NULL AND status = 'active' AND id IN (${ids.map(() => "?").join(",")})`,
        ids,
      );
      if (existing.length !== ids.length) return jsonError("active_members_only", 400);
    }
  }
  const columns = {
    name: "name",
    description: "description",
    leaderMemberId: "leader_member_id",
    isActive: "is_active",
  } as const;
  const assignments: string[] = [];
  const values: (string | number | null)[] = [];
  for (const [field, column] of Object.entries(columns))
    if (Object.hasOwn(parsed.data, field)) {
      assignments.push(`${column} = ?`);
      const value = parsed.data[field as keyof typeof parsed.data];
      values.push(field === "isActive" ? (value ? 1 : 0) : (value as string | number | null));
    }
  try {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [found] = await connection.execute<(RowDataPacket & { id: number })[]>(
        "SELECT id FROM ministries WHERE id = ? AND deleted_at IS NULL",
        [id],
      );
      if (!found.length) {
        await connection.rollback();
        return jsonError("not_found", 404);
      }
      if (assignments.length) {
        values.push(id);
        await connection.execute<ResultSetHeader>(
          `UPDATE ministries SET ${assignments.join(", ")} WHERE id = ?`,
          values,
        );
      }
      if (parsed.data.memberIds) {
        await connection.execute("DELETE FROM ministry_members WHERE ministry_id = ?", [id]);
        if (parsed.data.memberIds.length)
          await connection.execute(
            `INSERT INTO ministry_members (ministry_id, member_id) VALUES ${parsed.data.memberIds.map(() => "(?, ?)").join(", ")}`,
            parsed.data.memberIds.flatMap((memberId) => [id, memberId]),
          );
      }
      await connection.commit();
      return jsonOk({ saved: true });
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ER_DUP_ENTRY"
    )
      return jsonError("ministry_name_exists", 409);
    return jsonError("internal_error", 500);
  }
}

export async function DELETE(_request: Request, context: Context) {
  const auth = await requireSession(["admin"], "ministries", "delete");
  if ("response" in auth) return auth.response;
  const id = await getId(context);
  if (!id) return jsonError("not_found", 404);
  try {
    const [result] = await db.execute<ResultSetHeader>(
      "UPDATE ministries SET deleted_at = NOW(3), deleted_by_user_id = ? WHERE id = ? AND deleted_at IS NULL",
      [auth.user.id, id],
    );
    return result.affectedRows ? new Response(null, { status: 204 }) : jsonError("not_found", 404);
  } catch {
    return jsonError("ministry_in_use", 409);
  }
}
