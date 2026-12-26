import type { RowDataPacket } from "mysql2";
import { z } from "zod";
import { db } from "@/lib/db";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { isMeetingType, isScheduledDate, MEETING_LABELS } from "@/lib/server/attendance";
import { requireSession } from "@/lib/server/session";

interface MemberRosterRow extends RowDataPacket {
  id: number;
  first_name: string;
  last_name: string;
  phone: string | null;
  email: string | null;
}
interface SessionRow extends RowDataPacket {
  id: number;
  status: "draft" | "finalized";
  service_date: string;
  finalized_at: Date | null;
}
interface PresentRow extends RowDataPacket {
  member_id: number;
}

const saveSchema = z.object({
  meetingType: z.enum(["prayer_meeting", "sunday_service", "gospel_hour"]),
  serviceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  presentMemberIds: z.array(z.number().int().positive()).max(500),
  finalize: z.boolean(),
});

export async function GET(request: Request) {
  const auth = await requireSession(undefined, "attendance");
  if ("response" in auth) return auth.response;
  const url = new URL(request.url);
  const type = url.searchParams.get("meetingType");
  const date = url.searchParams.get("date") ?? "";
  if (!isMeetingType(type) || !isScheduledDate(type, date))
    return jsonError("invalid_service_date", 400);
  try {
    const [[members], [sessions]] = await Promise.all([
      db.execute<MemberRosterRow[]>(
        "SELECT id, first_name, last_name, phone, email FROM members WHERE deleted_at IS NULL AND status = 'active' ORDER BY first_name, last_name, id",
      ),
      db.execute<SessionRow[]>(
        "SELECT id, status, DATE_FORMAT(service_date, '%Y-%m-%d') AS service_date, finalized_at FROM attendance_sessions WHERE meeting_type = ? AND service_date = ? LIMIT 1",
        [type, date],
      ),
    ]);
    const session = sessions[0] ?? null;
    let presentMemberIds: number[] = [];
    if (session) {
      const [present] = await db.execute<PresentRow[]>(
        "SELECT member_id FROM attendance_present WHERE session_id = ?",
        [session.id],
      );
      presentMemberIds = present.map((row) => row.member_id);
    }
    return jsonOk({
      meeting: { type, ...MEETING_LABELS[type] },
      members,
      session,
      presentMemberIds,
    });
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function POST(request: Request) {
  const auth = await requireSession(["admin", "leader"], "attendance", "update");
  if ("response" in auth) return auth.response;
  const parsed = await parseJson(request, saveSchema);
  if (!parsed.success) return parsed.response;
  const data = parsed.data;
  if (!isScheduledDate(data.meetingType, data.serviceDate))
    return jsonError("invalid_service_date", 400);

  const ids = [...new Set(data.presentMemberIds)];
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    if (ids.length) {
      const placeholders = ids.map(() => "?").join(",");
      const [active] = await connection.execute<MemberRosterRow[]>(
        `SELECT id FROM members WHERE deleted_at IS NULL AND status = 'active' AND id IN (${placeholders})`,
        ids,
      );
      if (active.length !== ids.length) {
        await connection.rollback();
        return jsonError("inactive_or_unknown_member", 400);
      }
    }
    await connection.execute(
      `INSERT INTO attendance_sessions (meeting_type, service_date, status, created_by_user_id, created_by_name, finalized_by_user_id, finalized_by_name, finalized_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, IF(?, UTC_TIMESTAMP(3), NULL))
       ON DUPLICATE KEY UPDATE status = VALUES(status), finalized_by_user_id = VALUES(finalized_by_user_id), finalized_by_name = VALUES(finalized_by_name), finalized_at = VALUES(finalized_at)`,
      [
        data.meetingType,
        data.serviceDate,
        data.finalize ? "finalized" : "draft",
        auth.user.id,
        auth.user.displayName,
        data.finalize ? auth.user.id : null,
        data.finalize ? auth.user.displayName : null,
        data.finalize,
      ],
    );
    const [sessionRows] = await connection.execute<SessionRow[]>(
      "SELECT id, status, DATE_FORMAT(service_date, '%Y-%m-%d') AS service_date, finalized_at FROM attendance_sessions WHERE meeting_type = ? AND service_date = ? FOR UPDATE",
      [data.meetingType, data.serviceDate],
    );
    const session = sessionRows[0];
    await connection.execute("DELETE FROM attendance_present WHERE session_id = ?", [session.id]);
    for (const memberId of ids) {
      await connection.execute(
        "INSERT INTO attendance_present (session_id, member_id, marked_by_user_id, marked_by_name) VALUES (?, ?, ?, ?)",
        [session.id, memberId, auth.user.id, auth.user.displayName],
      );
    }
    await connection.commit();
    return jsonOk({
      session: { id: session.id, status: session.status, serviceDate: data.serviceDate },
      presentCount: ids.length,
    });
  } catch {
    await connection.rollback();
    return jsonError("internal_error", 500);
  } finally {
    connection.release();
  }
}
