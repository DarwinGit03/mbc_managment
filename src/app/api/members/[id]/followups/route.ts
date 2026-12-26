import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { z } from "zod";
import { db } from "@/lib/db";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";

interface FollowupRow extends RowDataPacket {
  id: number;
  action_note: string;
  shepherding_type_name: string | null;
  next_follow_up_date: string | null;
  created_by_name: string;
  created_at: Date;
}
interface MemberRow extends RowDataPacket {
  id: number;
}
const followupSchema = z.object({
  shepherdingTypeId: z.number().int().positive().nullable().optional(),
  actionNote: z.string().trim().min(2).max(3000),
  nextFollowUpDate: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal("")]).optional(),
});

type RouteContext = { params: Promise<{ id: string }> };
async function memberIdFrom(context: RouteContext): Promise<number | null> {
  const { id } = await context.params;
  return /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id)) ? Number(id) : null;
}

export async function GET(_request: Request, context: RouteContext) {
  const auth = await requireSession(undefined, "attendance");
  if ("response" in auth) return auth.response;
  const memberId = await memberIdFrom(context);
  if (!memberId) return jsonError("not_found", 404);
  try {
    const [rows] = await db.execute<FollowupRow[]>(
      `SELECT followup.id, followup.action_note,
        COALESCE(followup.shepherding_type_name, type.name) AS shepherding_type_name,
        DATE_FORMAT(followup.next_follow_up_date, '%Y-%m-%d') AS next_follow_up_date,
        followup.created_by_name, followup.created_at
       FROM member_followups followup
       LEFT JOIN member_shepherding_types type ON type.id = followup.shepherding_type_id
       WHERE followup.member_id = ?
       ORDER BY followup.created_at DESC, followup.id DESC`,
      [memberId],
    );
    return jsonOk({
      followups: rows.map((row) => ({
        id: row.id,
        actionNote: row.action_note,
        shepherdingTypeName: row.shepherding_type_name,
        nextFollowUpDate: row.next_follow_up_date,
        createdByName: row.created_by_name,
        createdAt: row.created_at,
      })),
    });
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireSession(["admin", "leader"], "attendance", "create");
  if ("response" in auth) return auth.response;
  const memberId = await memberIdFrom(context);
  if (!memberId) return jsonError("not_found", 404);
  const parsed = await parseJson(request, followupSchema);
  if (!parsed.success) return parsed.response;
  try {
    const [members] = await db.execute<MemberRow[]>(
      "SELECT id FROM members WHERE id = ? AND deleted_at IS NULL LIMIT 1",
      [memberId],
    );
    if (!members[0]) return jsonError("member_not_found", 404);
    let shepherdingType: { id: number; name: string } | null = null;
    if (parsed.data.shepherdingTypeId != null) {
      const [types] = await db.execute<(RowDataPacket & { id: number; name: string })[]>(
        "SELECT id, name FROM member_shepherding_types WHERE id = ? LIMIT 1",
        [parsed.data.shepherdingTypeId],
      );
      if (!types[0]) return jsonError("shepherding_type_not_found", 400);
      shepherdingType = types[0];
    }
    const [result] = await db.execute<ResultSetHeader>(
      `INSERT INTO member_followups (
        member_id, shepherding_type_id, shepherding_type_name, action_note,
        next_follow_up_date, created_by_user_id, created_by_name
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        memberId,
        shepherdingType?.id ?? null,
        shepherdingType?.name ?? null,
        parsed.data.actionNote,
        parsed.data.nextFollowUpDate || null,
        auth.user.id,
        auth.user.displayName,
      ],
    );
    const [rows] = await db.execute<FollowupRow[]>(
      `SELECT id, action_note, shepherding_type_name,
        DATE_FORMAT(next_follow_up_date, '%Y-%m-%d') AS next_follow_up_date,
        created_by_name, created_at
       FROM member_followups WHERE id = ? LIMIT 1`,
      [result.insertId],
    );
    const row = rows[0];
    return jsonOk(
      {
        followup: {
          id: row.id,
          actionNote: row.action_note,
          shepherdingTypeName: row.shepherding_type_name,
          nextFollowUpDate: row.next_follow_up_date,
          createdByName: row.created_by_name,
          createdAt: row.created_at,
        },
      },
      201,
    );
  } catch {
    return jsonError("internal_error", 500);
  }
}
