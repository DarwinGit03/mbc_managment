import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { synchronizeEventStatuses } from "@/lib/server/events";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { inviteRegistrationImportSchema } from "@/lib/validation/invite-registration";

interface InviteRegistrationRow extends RowDataPacket {
  id: number;
  first_name: string;
  surname: string | null;
  invited_by: string | null;
  facebook_info: string | null;
  birthday: string | null;
  address: string | null;
  contact_number: string | null;
  email: string | null;
  contact_person: string | null;
  contact_person_number: string | null;
  member_id: number | null;
  created_by_name: string;
  created_at: string;
  history_count: number;
}

interface GatheringRow extends RowDataPacket {
  id: number;
  title: string;
  starts_at: string;
  status: string;
}

export async function GET() {
  const auth = await requireSession(undefined, "invite_registrations");
  if ("response" in auth) return auth.response;

  try {
    await synchronizeEventStatuses();
    const [[rows], [gatherings]] = await Promise.all([
      db.execute<InviteRegistrationRow[]>(
        `SELECT person.id, person.first_name, person.surname, person.invited_by, person.facebook_info,
        DATE_FORMAT(person.birthday, '%Y-%m-%d') AS birthday,
        person.address, person.contact_number, person.email, person.contact_person, person.contact_person_number,
        person.member_id,
        person.created_by_name, DATE_FORMAT(person.created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
        (SELECT COUNT(*) FROM invite_registration_history history
          WHERE history.invite_registration_id = person.id AND history.deleted_at IS NULL) AS history_count
        FROM invite_registrations person
        WHERE person.deleted_at IS NULL
        ORDER BY person.updated_at DESC, person.created_at DESC, person.id DESC
        LIMIT 1000`,
      ),
      db.execute<GatheringRow[]>(
        `SELECT id, title, DATE_FORMAT(starts_at, '%Y-%m-%d %H:%i:%s') AS starts_at, status
        FROM events
        WHERE deleted_at IS NULL AND status IN ('upcoming', 'ongoing', 'completed')
        ORDER BY starts_at DESC, id DESC`,
      ),
    ]);
    return jsonOk({
      registrations: rows.map((row) => ({
        id: row.id,
        firstName: row.first_name,
        surname: row.surname,
        invitedBy: row.invited_by,
        facebookInfo: row.facebook_info,
        birthday: row.birthday,
        address: row.address,
        contactNumber: row.contact_number,
        email: row.email,
        contactPerson: row.contact_person,
        contactPersonNumber: row.contact_person_number,
        memberId: row.member_id,
        createdByName: row.created_by_name,
        createdAt: row.created_at,
        historyCount: Number(row.history_count),
      })),
      gatherings: gatherings.map((event) => ({
        id: event.id,
        title: event.title,
        startsAt: event.starts_at,
        status: event.status,
      })),
    });
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function POST(request: Request) {
  const auth = await requireSession(["admin", "leader"], "invite_registrations", "create");
  if ("response" in auth) return auth.response;

  const parsed = await parseJson(request, inviteRegistrationImportSchema);
  if (!parsed.success) return parsed.response;

  const connection = await db.getConnection();
  try {
    await synchronizeEventStatuses();
    await connection.beginTransaction();
    const [eventRows] = await connection.execute<GatheringRow[]>(
      "SELECT id, title, DATE(starts_at) AS starts_at, status FROM events WHERE id = ? AND deleted_at IS NULL LIMIT 1",
      [parsed.data.eventId],
    );
    const event = eventRows[0];
    if (!event || !["upcoming", "ongoing", "completed"].includes(event.status)) {
      await connection.rollback();
      return jsonError("invite_gathering_not_found", 400);
    }

    const seenKeys = new Set<string>();
    for (const [index, record] of parsed.data.records.entries()) {
      const nameKey = `${record.firstName.trim().toLocaleLowerCase()}|${(record.surname ?? "").trim().toLocaleLowerCase()}`;
      const emailKey = record.email?.trim().toLocaleLowerCase();
      const keys = [nameKey, ...(emailKey ? [`email:${emailKey}`] : [])];
      if (keys.some((key) => seenKeys.has(key))) {
        await connection.rollback();
        return jsonError("invite_already_uploaded", 409, [
          {
            field: `row ${index + 2}`,
            message: "This invitee appears more than once in the upload for this gathering.",
          },
        ]);
      }
      keys.forEach((key) => seenKeys.add(key));

      const [existingHistory] = await connection.execute<RowDataPacket[]>(
        `SELECT history.id
         FROM invite_registration_history history
         INNER JOIN invite_registrations person ON person.id = history.invite_registration_id
         WHERE history.activity_type = 'event_invitation'
           AND history.deleted_at IS NULL AND person.deleted_at IS NULL
           AND history.event_id = ? AND history.activity_date = ?
           AND (
             (LOWER(TRIM(person.first_name)) = LOWER(TRIM(?))
               AND LOWER(TRIM(COALESCE(person.surname, ''))) = LOWER(TRIM(COALESCE(?, ''))))
             OR (? IS NOT NULL AND LOWER(person.email) = LOWER(?))
           )
         LIMIT 1`,
        [event.id, event.starts_at, record.firstName, record.surname, record.email, record.email],
      );
      if (existingHistory[0]) {
        await connection.rollback();
        return jsonError("invite_already_uploaded", 409, [
          {
            field: `row ${index + 2}`,
            message: "This invitee was already uploaded for this gathering and date.",
          },
        ]);
      }
    }

    for (const record of parsed.data.records) {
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
          invite_registration_id, activity_type, event_id, activity_name,
          activity_date, created_by_user_id, created_by_name
        ) VALUES (?, 'event_invitation', ?, ?, ?, ?, ?)`,
        [inviteeId, event.id, event.title, event.starts_at, auth.user.id, auth.user.displayName],
      );
    }
    await connection.commit();
    return jsonOk({ imported: parsed.data.records.length }, 201);
  } catch {
    await connection.rollback();
    return jsonError("internal_error", 500);
  } finally {
    connection.release();
  }
}
