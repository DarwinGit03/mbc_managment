import type { MeetingType } from "@/lib/domain";
import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/server/http";
import { MEETING_LABELS } from "@/lib/server/attendance";
import { requireSession } from "@/lib/server/session";
import { MEMBER_STATUSES } from "@/lib/domain";

interface MemberRow extends RowDataPacket {
  id: number;
  first_name: string;
  last_name: string;
  preferred_name: string | null;
  status: (typeof MEMBER_STATUSES)[number];
  enrolled_date: string;
  next_follow_up_date: string | null;
  last_follow_up_date: string | null;
}
interface SessionRow extends RowDataPacket {
  id: number;
  meeting_type: MeetingType;
  service_date: string;
}
interface PresentRow extends RowDataPacket {
  session_id: number;
  member_id: number;
}

export async function GET(request: Request) {
  const auth = await requireSession(undefined, "attendance");
  if ("response" in auth) return auth.response;
  const statusFilter = new URL(request.url).searchParams.get("status") ?? "active";
  if (statusFilter !== "all" && !(MEMBER_STATUSES as readonly string[]).includes(statusFilter))
    return jsonError("invalid_status", 400);
  try {
    const [[members], [sessions], [present]] = await Promise.all([
      db.execute<MemberRow[]>(
        `SELECT m.id, m.first_name, m.last_name, m.preferred_name, m.status,
          DATE_FORMAT(m.created_at, '%Y-%m-%d') AS enrolled_date,
          (SELECT DATE_FORMAT(f.next_follow_up_date, '%Y-%m-%d') FROM member_followups f
           WHERE f.member_id = m.id ORDER BY f.created_at DESC, f.id DESC LIMIT 1) AS next_follow_up_date,
          (SELECT DATE_FORMAT(f.created_at, '%Y-%m-%d') FROM member_followups f
           WHERE f.member_id = m.id ORDER BY f.created_at DESC, f.id DESC LIMIT 1) AS last_follow_up_date
       FROM members m WHERE m.deleted_at IS NULL${statusFilter === "all" ? "" : " AND m.status = ?"} ORDER BY m.first_name, m.last_name, m.id`,
        statusFilter === "all" ? [] : [statusFilter],
      ),
      db.execute<SessionRow[]>(
        "SELECT id, meeting_type, DATE_FORMAT(service_date, '%Y-%m-%d') AS service_date FROM attendance_sessions WHERE status = 'finalized' ORDER BY service_date DESC, id DESC",
      ),
      db.execute<PresentRow[]>(
        "SELECT p.session_id, p.member_id FROM attendance_present p INNER JOIN attendance_sessions s ON s.id = p.session_id WHERE s.status = 'finalized'",
      ),
    ]);

    const presentBySession = new Map<number, Set<number>>();
    for (const row of present) {
      const set = presentBySession.get(row.session_id) ?? new Set<number>();
      set.add(row.member_id);
      presentBySession.set(row.session_id, set);
    }
    const sundayByDate = new Map<
      string,
      Partial<Record<"sunday_service" | "gospel_hour", SessionRow>>
    >();
    for (const session of sessions) {
      if (session.meeting_type === "prayer_meeting") continue;
      const day = sundayByDate.get(session.service_date) ?? {};
      day[session.meeting_type] = session;
      sundayByDate.set(session.service_date, day);
    }
    const prayerSessions = sessions.filter((session) => session.meeting_type === "prayer_meeting");
    const worshipSessions = sessions.filter((session) => session.meeting_type === "sunday_service");
    const gospelSessions = sessions.filter((session) => session.meeting_type === "gospel_hour");
    const sundayDates = [...sundayByDate.entries()].sort(([left], [right]) =>
      right.localeCompare(left),
    );

    const rows = members.map((member) => {
      const countMisses = (memberSessions: SessionRow[]) => {
        let consecutiveMisses = 0;
        let lastAttendedDate: string | null = null;
        for (const session of memberSessions) {
          if (session.service_date < member.enrolled_date) continue;
          if (presentBySession.get(session.id)?.has(member.id)) {
            lastAttendedDate = session.service_date;
            break;
          }
          consecutiveMisses += 1;
        }
        return { consecutiveMisses, lastAttendedDate };
      };

      let sundayMisses = 0;
      let lastSundayAttended: string | null = null;
      for (const [date, services] of sundayDates) {
        if (date < member.enrolled_date) continue;
        const worshipPresent = services.sunday_service
          ? (presentBySession.get(services.sunday_service.id)?.has(member.id) ?? false)
          : false;
        const gospelPresent = services.gospel_hour
          ? (presentBySession.get(services.gospel_hour.id)?.has(member.id) ?? false)
          : false;
        if (worshipPresent || gospelPresent) {
          lastSundayAttended ??= date;
          break;
        }
        // One missed Sunday is counted only after both Sunday roll calls are finalized.
        if (services.sunday_service && services.gospel_hour) sundayMisses += 1;
      }

      return {
        id: member.id,
        firstName: member.first_name,
        lastName: member.last_name,
        preferredName: member.preferred_name,
        nextFollowUpDate: member.next_follow_up_date,
        lastFollowUpDate: member.last_follow_up_date,
        services: {
          sunday_service: countMisses(worshipSessions),
          gospel_hour: countMisses(gospelSessions),
          prayer_meeting: countMisses(prayerSessions),
          sunday_attendance: {
            consecutiveMisses: sundayMisses,
            lastAttendedDate: lastSundayAttended,
          },
        },
      };
    });
    return jsonOk({
      rows,
      meetings: {
        prayer_meeting: MEETING_LABELS.prayer_meeting,
        sunday_attendance: { label: "Sunday Service", time: "Missed all Sunday services" },
        sunday_service: { label: "Worship Service", time: "Sunday at 9:30 AM" },
        gospel_hour: { label: "Gospel Hour", time: "Sunday at 5:00 PM" },
      },
    });
  } catch {
    return jsonError("internal_error", 500);
  }
}
