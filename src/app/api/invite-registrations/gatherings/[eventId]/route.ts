import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";

interface GatheringInviteeRow extends RowDataPacket {
  history_id: number;
  first_name: string;
  surname: string | null;
  invited_by: string | null;
  contact_number: string | null;
  email: string | null;
  activity_date: string | null;
  created_at: string;
}

interface GatheringMemberRow extends RowDataPacket {
  registration_id: number;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  created_at: string;
  gathering_date: string;
}

export async function GET(request: Request, { params }: { params: Promise<{ eventId: string }> }) {
  const auth = await requireSession(undefined, "invite_registrations");
  if ("response" in auth) return auth.response;

  const { eventId: rawEventId } = await params;
  const eventId = Number(rawEventId);
  if (!Number.isSafeInteger(eventId) || eventId < 1) {
    return jsonError("invite_gathering_not_found", 404);
  }

  const url = new URL(request.url);
  const sort = url.searchParams.get("sort") === "name" ? "name" : "date";
  const direction = url.searchParams.get("direction") === "asc" ? "ASC" : "DESC";
  try {
    const [[inviteRows], [memberRows]] = await Promise.all([
      db.execute<GatheringInviteeRow[]>(
        `SELECT history.id AS history_id, person.first_name, person.surname,
              person.invited_by, person.contact_number, person.email,
              DATE_FORMAT(history.activity_date, '%Y-%m-%d') AS activity_date,
              DATE_FORMAT(history.created_at, '%Y-%m-%d %H:%i:%s') AS created_at
       FROM invite_registration_history history
       INNER JOIN invite_registrations person ON person.id = history.invite_registration_id
       WHERE history.event_id = ? AND history.activity_type = 'event_invitation'
         AND history.deleted_at IS NULL AND person.deleted_at IS NULL
       LIMIT 1000`,
        [eventId],
      ),
      db.execute<GatheringMemberRow[]>(
        `SELECT registration.id AS registration_id, member.first_name, member.last_name,
                member.email, member.phone,
                DATE_FORMAT(registration.created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
                DATE_FORMAT(event.starts_at, '%Y-%m-%d') AS gathering_date
         FROM member_event_registrations registration
         INNER JOIN members member ON member.id = registration.member_id
         INNER JOIN events event ON event.id = registration.event_id
         WHERE registration.event_id = ? AND registration.deleted_at IS NULL
           AND member.deleted_at IS NULL AND event.deleted_at IS NULL
         LIMIT 1000`,
        [eventId],
      ),
    ]);
    const invitees = [
      ...inviteRows.map((row) => ({
        historyId: `invite-${row.history_id}`,
        recordType: "Invite" as const,
        firstName: row.first_name,
        surname: row.surname,
        invitedBy: row.invited_by,
        contactNumber: row.contact_number,
        email: row.email,
        gatheringDate: row.activity_date,
        recordedAt: row.created_at,
      })),
      ...memberRows.map((row) => ({
        historyId: `member-${row.registration_id}`,
        recordType: "Member" as const,
        firstName: row.first_name,
        surname: row.last_name,
        invitedBy: null,
        contactNumber: row.phone,
        email: row.email,
        gatheringDate: row.gathering_date,
        recordedAt: row.created_at,
      })),
    ].sort((left, right) => {
      const comparison =
        sort === "name"
          ? `${left.firstName} ${left.surname ?? ""}`.localeCompare(
              `${right.firstName} ${right.surname ?? ""}`,
            )
          : (left.gatheringDate ?? left.recordedAt).localeCompare(
              right.gatheringDate ?? right.recordedAt,
            );
      return direction === "ASC" ? comparison : -comparison;
    });
    return jsonOk({
      invitees,
    });
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ eventId: string }> },
) {
  const auth = await requireSession(["admin", "leader"], "invite_registrations", "delete");
  if ("response" in auth) return auth.response;
  const { eventId: rawEventId } = await params;
  const eventId = Number(rawEventId);
  const url = new URL(request.url);
  const recordId = Number(url.searchParams.get("recordId"));
  const recordType = url.searchParams.get("recordType");
  if (
    !Number.isSafeInteger(eventId) ||
    eventId < 1 ||
    !Number.isSafeInteger(recordId) ||
    recordId < 1
  )
    return jsonError("invite_gathering_not_found", 404);
  try {
    let result: ResultSetHeader;
    if (recordType === "Invite") {
      [result] = await db.execute<ResultSetHeader>(
        `UPDATE invite_registration_history SET deleted_at = NOW(3), deleted_by_user_id = ?
         WHERE id = ? AND event_id = ? AND activity_type = 'event_invitation' AND deleted_at IS NULL`,
        [auth.user.id, recordId, eventId],
      );
    } else if (recordType === "Member") {
      [result] = await db.execute<ResultSetHeader>(
        `UPDATE member_event_registrations SET deleted_at = NOW(3), deleted_by_user_id = ?
         WHERE id = ? AND event_id = ? AND deleted_at IS NULL`,
        [auth.user.id, recordId, eventId],
      );
    } else {
      return jsonError("invite_gathering_not_found", 404);
    }
    if (!result.affectedRows) return jsonError("invite_gathering_not_found", 404);
    return jsonOk({ deleted: true });
  } catch {
    return jsonError("internal_error", 500);
  }
}
