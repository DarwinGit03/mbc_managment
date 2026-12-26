import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { inviteRegistrationImportSchema } from "@/lib/validation/invite-registration";

interface EventDateRow extends RowDataPacket {
  id: number;
  service_date: string;
}

export async function POST(request: Request) {
  const auth = await requireSession(["admin", "leader"], "invite_registrations");
  if ("response" in auth) return auth.response;

  const parsed = await parseJson(request, inviteRegistrationImportSchema);
  if (!parsed.success) return parsed.response;

  try {
    const [events] = await db.execute<EventDateRow[]>(
      "SELECT id, DATE_FORMAT(starts_at, '%Y-%m-%d') AS service_date FROM events WHERE id = ? AND deleted_at IS NULL LIMIT 1",
      [parsed.data.eventId],
    );
    const event = events[0];
    if (!event) return jsonError("invite_gathering_not_found", 404);

    const duplicates: { index: number; message: string }[] = [];
    const seenInFile = new Set<string>();
    for (const [index, record] of parsed.data.records.entries()) {
      const nameKey = `${record.firstName.trim().toLocaleLowerCase()}|${(record.surname ?? "").trim().toLocaleLowerCase()}`;
      const emailKey = record.email?.trim().toLocaleLowerCase();
      const keys = [nameKey, ...(emailKey ? [`email:${emailKey}`] : [])];
      if (keys.some((key) => seenInFile.has(key))) {
        duplicates.push({
          index,
          message: "Already uploaded in this file for the selected gathering.",
        });
        keys.forEach((key) => seenInFile.add(key));
        continue;
      }
      keys.forEach((key) => seenInFile.add(key));

      const [history] = await db.execute<RowDataPacket[]>(
        `SELECT history.id
         FROM invite_registration_history history
         INNER JOIN invite_registrations person ON person.id = history.invite_registration_id AND person.deleted_at IS NULL
         WHERE history.activity_type = 'event_invitation'
           AND history.deleted_at IS NULL AND history.event_id = ? AND history.activity_date = ?
           AND (
             (LOWER(TRIM(person.first_name)) = LOWER(TRIM(?))
               AND LOWER(TRIM(COALESCE(person.surname, ''))) = LOWER(TRIM(COALESCE(?, ''))))
             OR (? IS NOT NULL AND LOWER(person.email) = LOWER(?))
           )
         LIMIT 1`,
        [
          event.id,
          event.service_date,
          record.firstName,
          record.surname,
          record.email,
          record.email,
        ],
      );
      if (history[0]) {
        duplicates.push({ index, message: "Already uploaded for this gathering and date." });
      }
    }
    return jsonOk({ duplicates });
  } catch {
    return jsonError("internal_error", 500);
  }
}
