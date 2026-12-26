import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { synchronizeEventStatuses } from "@/lib/server/events";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { manualInviteRegistrationSchema } from "@/lib/validation/invite-registration";

interface ActivityRow extends RowDataPacket {
  id: number;
  title: string;
  starts_at: string;
  status: string;
}

interface DiscipleshipActivityRow extends RowDataPacket {
  id: number;
  name: string;
}

export async function POST(request: Request) {
  const auth = await requireSession(["admin", "leader"], "invite_registrations", "create");
  if ("response" in auth) return auth.response;

  const parsed = await parseJson(request, manualInviteRegistrationSchema);
  if (!parsed.success) return parsed.response;
  const record = parsed.data;
  const connection = await db.getConnection();

  try {
    await synchronizeEventStatuses();
    await connection.beginTransaction();
    let activityName = record.activityName?.trim() ?? "";
    let activityDate = record.activityDate ?? null;
    let eventId: number | null = null;

    if (record.activityType === "event_invitation" && record.eventId) {
      const [events] = await connection.execute<ActivityRow[]>(
        `SELECT id, title, DATE(starts_at) AS starts_at, status FROM events
        WHERE id = ? AND deleted_at IS NULL AND status IN ('upcoming', 'ongoing', 'completed') LIMIT 1`,
        [record.eventId],
      );
      const event = events[0];
      if (!event) {
        await connection.rollback();
        return jsonError("invite_gathering_not_found", 400);
      }
      activityName = event.title;
      activityDate = event.starts_at;
      eventId = event.id;
    }

    let discipleshipActivityId: number | null = null;
    if (record.activityType === "discipleship" && record.discipleshipActivityId) {
      const [activities] = await connection.execute<DiscipleshipActivityRow[]>(
        "SELECT id, name FROM invite_discipleship_activities WHERE id = ? LIMIT 1",
        [record.discipleshipActivityId],
      );
      const selectedActivity = activities[0];
      if (!selectedActivity) {
        await connection.rollback();
        return jsonError("discipleship_activity_not_found", 400);
      }
      activityName = selectedActivity.name;
      discipleshipActivityId = selectedActivity.id;
    }

    let inviteeId: number | undefined;
    if (record.email) {
      const [matches] = await connection.execute<(RowDataPacket & { id: number })[]>(
        "SELECT id FROM invite_registrations WHERE deleted_at IS NULL AND LOWER(email) = LOWER(?) ORDER BY id LIMIT 1",
        [record.email],
      );
      inviteeId = matches[0]?.id;
    }
    if (!inviteeId) {
      const [matches] = await connection.execute<(RowDataPacket & { id: number })[]>(
        `SELECT id FROM invite_registrations
         WHERE deleted_at IS NULL AND LOWER(TRIM(first_name)) = LOWER(TRIM(?))
           AND LOWER(TRIM(COALESCE(surname, ''))) = LOWER(TRIM(COALESCE(?, '')))
         ORDER BY id LIMIT 1`,
        [record.firstName, record.surname],
      );
      inviteeId = matches[0]?.id;
    }

    if (inviteeId) {
      await connection.execute(
        `UPDATE invite_registrations SET
          first_name = ?, surname = ?,
          invited_by = COALESCE(?, invited_by),
          facebook_info = COALESCE(?, facebook_info),
          birthday = COALESCE(?, birthday), address = COALESCE(?, address),
          contact_number = COALESCE(?, contact_number), email = COALESCE(?, email),
          contact_person = COALESCE(?, contact_person),
          contact_person_number = COALESCE(?, contact_person_number)
        WHERE id = ?`,
        [
          record.firstName,
          record.surname,
          record.invitedBy,
          record.facebookInfo,
          record.birthday,
          record.address,
          record.contactNumber,
          record.email,
          record.contactPerson,
          record.contactPersonNumber,
          inviteeId,
        ],
      );
    } else {
      const [result] = await connection.execute<ResultSetHeader>(
        `INSERT INTO invite_registrations (
          first_name, surname, invited_by, facebook_info, birthday, address,
          contact_number, email, contact_person, contact_person_number,
          created_by_user_id, created_by_name
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          record.firstName,
          record.surname,
          record.invitedBy,
          record.facebookInfo,
          record.birthday,
          record.address,
          record.contactNumber,
          record.email,
          record.contactPerson,
          record.contactPersonNumber,
          auth.user.id,
          auth.user.displayName,
        ],
      );
      inviteeId = result.insertId;
    }

    await connection.execute(
      `INSERT INTO invite_registration_history (
        invite_registration_id, activity_type, event_id, discipleship_activity_id,
        activity_name, activity_date,
        notes, created_by_user_id, created_by_name
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        inviteeId,
        record.activityType,
        eventId,
        discipleshipActivityId,
        activityName,
        activityDate,
        record.notes?.trim() || null,
        auth.user.id,
        auth.user.displayName,
      ],
    );

    await connection.commit();
    return jsonOk({ id: inviteeId }, 201);
  } catch {
    await connection.rollback();
    return jsonError("internal_error", 500);
  } finally {
    connection.release();
  }
}
