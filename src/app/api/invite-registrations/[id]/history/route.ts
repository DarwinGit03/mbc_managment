import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { synchronizeEventStatuses } from "@/lib/server/events";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { inviteActivitySchema } from "@/lib/validation/invite-registration";

interface HistoryRow extends RowDataPacket {
  id: number;
  activity_type: "event_invitation" | "personal_follow_up" | "discipleship";
  event_id: number | null;
  activity_name: string;
  activity_date: string | null;
  notes: string | null;
  created_by_name: string;
  created_at: string;
}

interface DiscipleshipActivityRow extends RowDataPacket {
  id: number;
  name: string;
}

interface EventRow extends RowDataPacket {
  id: number;
  title: string;
  starts_at: string;
  status: string;
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireSession(undefined, "invite_registrations");
  if ("response" in auth) return auth.response;
  const { id } = await params;
  if (!/^\d+$/.test(id)) return jsonError("not_found", 404);

  try {
    await synchronizeEventStatuses();
    const [[history], [gatherings], [discipleshipActivities]] = await Promise.all([
      db.execute<HistoryRow[]>(
        `SELECT id, activity_type, event_id, activity_name,
          DATE_FORMAT(activity_date, '%Y-%m-%d') AS activity_date,
          notes, created_by_name,
          DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at
        FROM invite_registration_history
        WHERE invite_registration_id = ? AND deleted_at IS NULL
        ORDER BY created_at DESC, id DESC`,
        [Number(id)],
      ),
      db.execute<EventRow[]>(
        `SELECT id, title, DATE_FORMAT(starts_at, '%Y-%m-%d %H:%i:%s') AS starts_at, status
        FROM events
        WHERE deleted_at IS NULL AND status IN ('upcoming', 'ongoing', 'completed')
        ORDER BY starts_at, id
        LIMIT 200`,
      ),
      db.execute<DiscipleshipActivityRow[]>(
        "SELECT id, name FROM invite_discipleship_activities ORDER BY name, id",
      ),
    ]);
    return jsonOk({
      history: history.map((item) => ({
        id: item.id,
        activityType: item.activity_type,
        eventId: item.event_id,
        activityName: item.activity_name,
        activityDate: item.activity_date,
        notes: item.notes,
        createdByName: item.created_by_name,
        createdAt: item.created_at,
      })),
      gatherings: gatherings.map((event) => ({
        id: event.id,
        title: event.title,
        startsAt: event.starts_at,
        status: event.status,
      })),
      discipleshipActivities: discipleshipActivities.map((activity) => ({
        id: activity.id,
        name: activity.name,
      })),
    });
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireSession(["admin", "leader"], "invite_registrations", "create");
  if ("response" in auth) return auth.response;
  const { id } = await params;
  if (!/^\d+$/.test(id)) return jsonError("invite_registration_not_found", 404);
  const parsed = await parseJson(request, inviteActivitySchema);
  if (!parsed.success) return parsed.response;

  try {
    await synchronizeEventStatuses();
    const [people] = await db.execute<RowDataPacket[]>(
      "SELECT id FROM invite_registrations WHERE id = ? AND deleted_at IS NULL LIMIT 1",
      [Number(id)],
    );
    if (!people[0]) return jsonError("invite_registration_not_found", 404);

    const activity = parsed.data;
    let activityName = activity.activityName?.trim() ?? "";
    let activityDate = activity.activityDate ?? null;
    let eventId: number | null = null;
    let discipleshipActivityId: number | null = null;
    if (activity.activityType === "event_invitation" && activity.eventId) {
      const [events] = await db.execute<EventRow[]>(
        `SELECT id, title, DATE(starts_at) AS starts_at, status FROM events
        WHERE id = ? AND deleted_at IS NULL AND status IN ('upcoming', 'ongoing', 'completed') LIMIT 1`,
        [activity.eventId],
      );
      const event = events[0];
      if (!event) {
        return jsonError("invite_gathering_not_found", 400);
      }
      activityName = event.title;
      activityDate = event.starts_at;
      eventId = event.id;
    }
    if (activity.activityType === "discipleship" && activity.discipleshipActivityId) {
      const [activities] = await db.execute<DiscipleshipActivityRow[]>(
        "SELECT id, name FROM invite_discipleship_activities WHERE id = ? LIMIT 1",
        [activity.discipleshipActivityId],
      );
      const selectedActivity = activities[0];
      if (!selectedActivity) return jsonError("discipleship_activity_not_found", 400);
      activityName = selectedActivity.name;
      discipleshipActivityId = selectedActivity.id;
    }

    const [result] = await db.execute<ResultSetHeader>(
      `INSERT INTO invite_registration_history (
        invite_registration_id, activity_type, event_id, discipleship_activity_id,
        activity_name, activity_date,
        notes, created_by_user_id, created_by_name
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        Number(id),
        activity.activityType,
        eventId,
        discipleshipActivityId,
        activityName,
        activityDate,
        activity.notes?.trim() || null,
        auth.user.id,
        auth.user.displayName,
      ],
    );
    return jsonOk({ id: result.insertId }, 201);
  } catch {
    return jsonError("internal_error", 500);
  }
}
