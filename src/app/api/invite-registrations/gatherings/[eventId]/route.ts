import type { RowDataPacket } from "mysql2";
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
  const orderBy =
    sort === "name"
      ? `person.first_name ${direction}, person.surname ${direction}, history.id ${direction}`
      : `history.activity_date ${direction}, history.id ${direction}`;

  try {
    const [rows] = await db.execute<GatheringInviteeRow[]>(
      `SELECT history.id AS history_id, person.first_name, person.surname,
              person.invited_by, person.contact_number, person.email,
              DATE_FORMAT(history.activity_date, '%Y-%m-%d') AS activity_date,
              DATE_FORMAT(history.created_at, '%Y-%m-%d %H:%i:%s') AS created_at
       FROM invite_registration_history history
       INNER JOIN invite_registrations person ON person.id = history.invite_registration_id
       WHERE history.event_id = ? AND history.activity_type = 'event_invitation'
       ORDER BY ${orderBy}
       LIMIT 1000`,
      [eventId],
    );
    return jsonOk({
      invitees: rows.map((row) => ({
        historyId: row.history_id,
        firstName: row.first_name,
        surname: row.surname,
        invitedBy: row.invited_by,
        contactNumber: row.contact_number,
        email: row.email,
        gatheringDate: row.activity_date,
        recordedAt: row.created_at,
      })),
    });
  } catch {
    return jsonError("internal_error", 500);
  }
}
