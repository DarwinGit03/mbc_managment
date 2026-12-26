import type { RowDataPacket } from "mysql2";
import { z } from "zod";
import { db } from "@/lib/db";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { isIsoDate } from "@/lib/server/attendance";
import { requireSession } from "@/lib/server/session";

interface SundayRow extends RowDataPacket {
  service_date: string;
  session_id: number | null;
  status: "draft" | "finalized" | null;
  attended_count: number;
}

interface PresentRow extends RowDataPacket {
  service_date: string;
  student_id: number;
}

const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
const saveSchema = z.object({
  serviceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  presentStudentIds: z.array(z.number().int().positive()).max(1000),
  finalize: z.boolean().default(false),
});

function isSunday(date: string) {
  return isIsoDate(date) && new Date(`${date}T12:00:00Z`).getUTCDay() === 0;
}

function manilaToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export async function GET(request: Request) {
  const auth = await requireSession(undefined, "sunday_school");
  if ("response" in auth) return auth.response;

  const month = new URL(request.url).searchParams.get("month") ?? "";
  if (!monthPattern.test(month)) return jsonError("invalid_month", 400);

  try {
    const [weeks] = await db.execute<SundayRow[]>(
      `SELECT DATE_FORMAT(session.service_date, '%Y-%m-%d') AS service_date,
        session.id AS session_id, session.status, COUNT(attendance.student_id) AS attended_count
      FROM sunday_school_sessions session
      LEFT JOIN sunday_school_attendance attendance ON attendance.session_id = session.id
      WHERE session.service_date >= ? AND session.service_date < DATE_ADD(?, INTERVAL 1 MONTH)
      GROUP BY session.id, session.service_date, session.status
      ORDER BY session.service_date`,
      [`${month}-01`, `${month}-01`],
    );

    const recordedDates = weeks.map((week) => week.service_date);
    let presentByDate: Record<string, number[]> = {};
    if (recordedDates.length) {
      const [rows] = await db.execute<PresentRow[]>(
        `SELECT DATE_FORMAT(session.service_date, '%Y-%m-%d') AS service_date,
          attendance.student_id
        FROM sunday_school_sessions session
        INNER JOIN sunday_school_attendance attendance ON attendance.session_id = session.id
        WHERE session.service_date IN (${recordedDates.map(() => "?").join(",")})`,
        recordedDates,
      );
      presentByDate = rows.reduce<Record<string, number[]>>((result, row) => {
        result[row.service_date] = [...(result[row.service_date] ?? []), row.student_id];
        return result;
      }, {});
    }

    return jsonOk({ weeks, presentByDate });
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function POST(request: Request) {
  const auth = await requireSession(["admin", "leader"], "sunday_school", "update");
  if ("response" in auth) return auth.response;
  const parsed = await parseJson(request, saveSchema);
  if (!parsed.success) return parsed.response;
  if (!isSunday(parsed.data.serviceDate)) return jsonError("invalid_sunday_school_date", 400);
  if (parsed.data.serviceDate > manilaToday()) return jsonError("future_sunday_school_date", 400);

  const studentIds = [...new Set(parsed.data.presentStudentIds)];
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    if (studentIds.length) {
      const placeholders = studentIds.map(() => "?").join(",");
      const [activeStudents] = await connection.execute<(RowDataPacket & { id: number })[]>(
        `SELECT id FROM sunday_school_students WHERE deleted_at IS NULL AND is_active = 1 AND id IN (${placeholders})`,
        studentIds,
      );
      if (activeStudents.length !== studentIds.length) {
        await connection.rollback();
        return jsonError("inactive_or_unknown_student", 400);
      }
    }

    await connection.execute(
      `INSERT INTO sunday_school_sessions
        (service_date, status, created_by_user_id, created_by_name, finalized_at)
      VALUES (?, ?, ?, ?, IF(?, UTC_TIMESTAMP(3), NULL))
      ON DUPLICATE KEY UPDATE status = VALUES(status), finalized_at = IF(VALUES(status) = 'finalized', COALESCE(finalized_at, UTC_TIMESTAMP(3)), NULL)`,
      [
        parsed.data.serviceDate,
        parsed.data.finalize ? "finalized" : "draft",
        auth.user.id,
        auth.user.displayName,
        parsed.data.finalize,
      ],
    );
    const [sessions] = await connection.execute<(RowDataPacket & { id: number })[]>(
      "SELECT id FROM sunday_school_sessions WHERE service_date = ? FOR UPDATE",
      [parsed.data.serviceDate],
    );
    const sessionId = sessions[0].id;
    await connection.execute("DELETE FROM sunday_school_attendance WHERE session_id = ?", [
      sessionId,
    ]);

    for (const studentId of studentIds) {
      await connection.execute(
        `INSERT INTO sunday_school_attendance
          (session_id, student_id, marked_by_user_id, marked_by_name)
        VALUES (?, ?, ?, ?)`,
        [sessionId, studentId, auth.user.id, auth.user.displayName],
      );
    }

    await connection.commit();
    return jsonOk({
      attendedCount: studentIds.length,
      serviceDate: parsed.data.serviceDate,
      status: parsed.data.finalize ? "finalized" : "draft",
    });
  } catch {
    await connection.rollback();
    return jsonError("internal_error", 500);
  } finally {
    connection.release();
  }
}
