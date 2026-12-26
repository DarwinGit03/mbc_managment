import type { RowDataPacket } from "mysql2";
import { z } from "zod";
import { db } from "@/lib/db";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { isIsoDate } from "@/lib/server/attendance";
import { requireSession } from "@/lib/server/session";

interface MemberRow extends RowDataPacket {
  id: number;
  first_name: string;
  last_name: string;
  phone: string | null;
  email: string | null;
}
interface SessionRow extends RowDataPacket {
  id: number;
  meeting_type: "sunday_service" | "gospel_hour";
  status: "draft" | "finalized";
  service_date: string;
  finalized_at: Date | null;
}
interface PresentRow extends RowDataPacket {
  session_id: number;
  member_id: number;
}

const schema = z.object({
  serviceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  worshipPresentMemberIds: z.array(z.number().int().positive()).max(500),
  gospelPresentMemberIds: z.array(z.number().int().positive()).max(500),
  finalize: z.boolean(),
});

export async function GET(request: Request) {
  const auth = await requireSession(undefined, "attendance");
  if ("response" in auth) return auth.response;
  const date = new URL(request.url).searchParams.get("date") ?? "";
  if (!isIsoDate(date) || new Date(`${date}T12:00:00Z`).getUTCDay() !== 0)
    return jsonError("invalid_service_date", 400);
  try {
    const [[members], [sessions]] = await Promise.all([
      db.execute<MemberRow[]>(
        "SELECT id, first_name, last_name, phone, email FROM members WHERE deleted_at IS NULL AND status = 'active' ORDER BY first_name, last_name, id",
      ),
      db.execute<SessionRow[]>(
        "SELECT id, meeting_type, status, DATE_FORMAT(service_date, '%Y-%m-%d') AS service_date, finalized_at FROM attendance_sessions WHERE meeting_type IN ('sunday_service', 'gospel_hour') AND service_date = ?",
        [date],
      ),
    ]);
    const sessionIds = sessions.map((session) => session.id);
    const presentByType: { sunday_service: number[]; gospel_hour: number[] } = {
      sunday_service: [],
      gospel_hour: [],
    };
    if (sessionIds.length) {
      const [present] = await db.execute<PresentRow[]>(
        `SELECT session_id, member_id FROM attendance_present WHERE session_id IN (${sessionIds.map(() => "?").join(",")})`,
        sessionIds,
      );
      for (const session of sessions)
        presentByType[session.meeting_type] = present
          .filter((row) => row.session_id === session.id)
          .map((row) => row.member_id);
    }
    return jsonOk({ members, sessions, presentByType });
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function POST(request: Request) {
  const auth = await requireSession(["admin", "leader"], "attendance", "update");
  if ("response" in auth) return auth.response;
  const parsed = await parseJson(request, schema);
  if (!parsed.success) return parsed.response;
  const data = parsed.data;
  if (!isIsoDate(data.serviceDate) || new Date(`${data.serviceDate}T12:00:00Z`).getUTCDay() !== 0)
    return jsonError("invalid_service_date", 400);

  const attendance = [
    { type: "sunday_service" as const, ids: [...new Set(data.worshipPresentMemberIds)] },
    { type: "gospel_hour" as const, ids: [...new Set(data.gospelPresentMemberIds)] },
  ];
  const allIds = [...new Set(attendance.flatMap((item) => item.ids))];
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    if (allIds.length) {
      const placeholders = allIds.map(() => "?").join(",");
      const [active] = await connection.execute<MemberRow[]>(
        `SELECT id, first_name, last_name, phone, email FROM members WHERE deleted_at IS NULL AND status = 'active' AND id IN (${placeholders})`,
        allIds,
      );
      if (active.length !== allIds.length) {
        await connection.rollback();
        return jsonError("inactive_or_unknown_member", 400);
      }
    }
    const saved = [];
    for (const service of attendance) {
      await connection.execute(
        `INSERT INTO attendance_sessions (meeting_type, service_date, status, created_by_user_id, created_by_name, finalized_by_user_id, finalized_by_name, finalized_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, IF(?, UTC_TIMESTAMP(3), NULL))
         ON DUPLICATE KEY UPDATE status = VALUES(status), finalized_by_user_id = VALUES(finalized_by_user_id), finalized_by_name = VALUES(finalized_by_name), finalized_at = VALUES(finalized_at)`,
        [
          service.type,
          data.serviceDate,
          data.finalize ? "finalized" : "draft",
          auth.user.id,
          auth.user.displayName,
          data.finalize ? auth.user.id : null,
          data.finalize ? auth.user.displayName : null,
          data.finalize,
        ],
      );
      const [sessions] = await connection.execute<SessionRow[]>(
        "SELECT id, meeting_type, status, DATE_FORMAT(service_date, '%Y-%m-%d') AS service_date, finalized_at FROM attendance_sessions WHERE meeting_type = ? AND service_date = ? FOR UPDATE",
        [service.type, data.serviceDate],
      );
      const session = sessions[0];
      await connection.execute("DELETE FROM attendance_present WHERE session_id = ?", [session.id]);
      for (const memberId of service.ids) {
        await connection.execute(
          "INSERT INTO attendance_present (session_id, member_id, marked_by_user_id, marked_by_name) VALUES (?, ?, ?, ?)",
          [session.id, memberId, auth.user.id, auth.user.displayName],
        );
      }
      saved.push({
        id: session.id,
        meetingType: service.type,
        status: session.status,
        serviceDate: data.serviceDate,
        presentCount: service.ids.length,
      });
    }
    await connection.commit();
    return jsonOk({ sessions: saved });
  } catch {
    await connection.rollback();
    return jsonError("internal_error", 500);
  } finally {
    connection.release();
  }
}
