import type { RowDataPacket } from "mysql2";
import { z } from "zod";
import { db } from "@/lib/db";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { isIsoDate } from "@/lib/server/attendance";
import { requireSession } from "@/lib/server/session";
import { MEMBER_STATUSES } from "@/lib/domain";

interface MemberRow extends RowDataPacket {
  id: number;
  first_name: string;
  last_name: string;
  phone: string | null;
  email: string | null;
  status: (typeof MEMBER_STATUSES)[number];
}
interface SessionRow extends RowDataPacket {
  id: number;
  meeting_type: "prayer_meeting" | "sunday_service" | "gospel_hour";
  status: "draft" | "finalized";
  service_date: string;
  finalized_at: Date | null;
}
interface PresentRow extends RowDataPacket {
  session_id: number;
  member_id: number;
}

const schema = z.object({
  weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  prayerPresentMemberIds: z.array(z.number().int().positive()).max(500),
  worshipPresentMemberIds: z.array(z.number().int().positive()).max(500),
  gospelPresentMemberIds: z.array(z.number().int().positive()).max(500),
  serviceTypes: z
    .array(z.enum(["prayer_meeting", "sunday_service", "gospel_hour"]))
    .min(1)
    .max(3),
  finalize: z.boolean(),
});
const schedule = [
  { meetingType: "prayer_meeting" as const, offset: 2, field: "prayerPresentMemberIds" as const },
  { meetingType: "sunday_service" as const, offset: 6, field: "worshipPresentMemberIds" as const },
  { meetingType: "gospel_hour" as const, offset: 6, field: "gospelPresentMemberIds" as const },
];
function isMonday(date: string) {
  return isIsoDate(date) && new Date(`${date}T12:00:00Z`).getUTCDay() === 1;
}
function addDays(date: string, days: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export async function GET(request: Request) {
  const auth = await requireSession(undefined, "attendance");
  if ("response" in auth) return auth.response;
  const weekStart = new URL(request.url).searchParams.get("weekStart") ?? "";
  const statusFilter = new URL(request.url).searchParams.get("status") ?? "active";
  if (!isMonday(weekStart)) return jsonError("invalid_week_start", 400);
  if (statusFilter !== "all" && !(MEMBER_STATUSES as readonly string[]).includes(statusFilter))
    return jsonError("invalid_status", 400);
  try {
    const dates = schedule.map((item) => addDays(weekStart, item.offset));
    const [[members], [sessions], [activeCount]] = await Promise.all([
      db.execute<MemberRow[]>(
        `SELECT id, first_name, last_name, phone, email, status FROM members WHERE deleted_at IS NULL${statusFilter === "all" ? "" : " AND status = ?"} ORDER BY first_name, last_name, id`,
        statusFilter === "all" ? [] : [statusFilter],
      ),
      db.execute<SessionRow[]>(
        "SELECT id, meeting_type, status, DATE_FORMAT(service_date, '%Y-%m-%d') AS service_date, finalized_at FROM attendance_sessions WHERE (meeting_type = 'prayer_meeting' AND service_date = ?) OR (meeting_type IN ('sunday_service', 'gospel_hour') AND service_date = ?)",
        [dates[0], dates[1]],
      ),
      db.execute<(RowDataPacket & { total: number })[]>(
        "SELECT COUNT(*) AS total FROM members WHERE deleted_at IS NULL AND status = 'active'",
      ),
    ]);
    const sessionIds = sessions.map((session) => session.id);
    const presentByType: Record<"prayer_meeting" | "sunday_service" | "gospel_hour", number[]> = {
      prayer_meeting: [],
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
    return jsonOk({
      members,
      activeMemberCount: Number(activeCount[0]?.total ?? 0),
      sessions,
      presentByType,
      serviceDates: { prayer_meeting: dates[0], sunday_service: dates[1], gospel_hour: dates[1] },
    });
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
  if (!isMonday(data.weekStart)) return jsonError("invalid_week_start", 400);

  const selectedTypes = new Set(data.serviceTypes);
  const attendance = schedule
    .filter((item) => selectedTypes.has(item.meetingType))
    .map((item) => ({
      meetingType: item.meetingType,
      serviceDate: addDays(data.weekStart, item.offset),
      ids: [...new Set(data[item.field])],
    }));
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
          service.meetingType,
          service.serviceDate,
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
        [service.meetingType, service.serviceDate],
      );
      const session = sessions[0];
      const [inactivePresent] = await connection.execute<PresentRow[]>(
        "SELECT ap.session_id, ap.member_id FROM attendance_present ap INNER JOIN members m ON m.id = ap.member_id WHERE ap.session_id = ? AND m.deleted_at IS NULL AND m.status <> 'active'",
        [session.id],
      );
      const memberIds = [
        ...new Set([...inactivePresent.map((row) => row.member_id), ...service.ids]),
      ];
      await connection.execute("DELETE FROM attendance_present WHERE session_id = ?", [session.id]);
      for (const memberId of memberIds) {
        await connection.execute(
          "INSERT INTO attendance_present (session_id, member_id, marked_by_user_id, marked_by_name) VALUES (?, ?, ?, ?)",
          [session.id, memberId, auth.user.id, auth.user.displayName],
        );
      }
      saved.push({
        id: session.id,
        meetingType: service.meetingType,
        status: session.status,
        serviceDate: service.serviceDate,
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
