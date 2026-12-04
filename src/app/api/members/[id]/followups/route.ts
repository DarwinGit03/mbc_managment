import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { z } from "zod";
import { db } from "@/lib/db";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";

interface FollowupRow extends RowDataPacket {
  id: number;
  action_note: string;
  next_follow_up_date: string | null;
  created_by_name: string;
  created_at: Date;
}
interface MemberRow extends RowDataPacket {
  id: number;
}
const followupSchema = z.object({
  actionNote: z.string().trim().min(2).max(3000),
  nextFollowUpDate: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal("")]).optional(),
});

type RouteContext = { params: Promise<{ id: string }> };
async function memberIdFrom(context: RouteContext): Promise<number | null> {
  const { id } = await context.params;
  return /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id)) ? Number(id) : null;
}

export async function GET(_request: Request, context: RouteContext) {
  const auth = await requireSession(["admin", "leader"]);
  if ("response" in auth) return auth.response;
  const memberId = await memberIdFrom(context);
  if (!memberId) return jsonError("not_found", 404);
  try {
    const [rows] = await db.execute<FollowupRow[]>(
      "SELECT id, action_note, DATE_FORMAT(next_follow_up_date, '%Y-%m-%d') AS next_follow_up_date, created_by_name, created_at FROM member_followups WHERE member_id = ? ORDER BY created_at DESC, id DESC",
      [memberId],
    );
    return jsonOk({
      followups: rows.map((row) => ({
        id: row.id,
        actionNote: row.action_note,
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
  const auth = await requireSession(["admin", "leader"]);
  if ("response" in auth) return auth.response;
  const memberId = await memberIdFrom(context);
  if (!memberId) return jsonError("not_found", 404);
  const parsed = await parseJson(request, followupSchema);
  if (!parsed.success) return parsed.response;
  try {
    const [members] = await db.execute<MemberRow[]>("SELECT id FROM members WHERE id = ? LIMIT 1", [
      memberId,
    ]);
    if (!members[0]) return jsonError("member_not_found", 404);
    const [result] = await db.execute<ResultSetHeader>(
      "INSERT INTO member_followups (member_id, action_note, next_follow_up_date, created_by_user_id, created_by_name) VALUES (?, ?, ?, ?, ?)",
      [
        memberId,
        parsed.data.actionNote,
        parsed.data.nextFollowUpDate || null,
        auth.user.id,
        auth.user.displayName,
      ],
    );
    const [rows] = await db.execute<FollowupRow[]>(
      "SELECT id, action_note, DATE_FORMAT(next_follow_up_date, '%Y-%m-%d') AS next_follow_up_date, created_by_name, created_at FROM member_followups WHERE id = ? LIMIT 1",
      [result.insertId],
    );
    const row = rows[0];
    return jsonOk(
      {
        followup: {
          id: row.id,
          actionNote: row.action_note,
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
