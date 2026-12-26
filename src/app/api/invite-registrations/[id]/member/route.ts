import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";

interface InviteeRow extends RowDataPacket {
  id: number;
  first_name: string;
  surname: string | null;
  email: string | null;
  contact_number: string | null;
  birthday: string | null;
  address: string | null;
  contact_person: string | null;
  contact_person_number: string | null;
  member_id: number | null;
}

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireSession(["admin", "leader"], "invite_registrations", "create");
  if ("response" in auth) return auth.response;

  const { id: rawId } = await params;
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id < 1) return jsonError("invite_registration_not_found", 404);
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute<InviteeRow[]>(
      `SELECT id, first_name, surname, email, contact_number,
              DATE_FORMAT(birthday, '%Y-%m-%d') AS birthday, address,
              contact_person, contact_person_number, member_id
       FROM invite_registrations WHERE id = ? AND deleted_at IS NULL FOR UPDATE`,
      [id],
    );
    const invitee = rows[0];
    if (!invitee) {
      await connection.rollback();
      return jsonError("invite_registration_not_found", 404);
    }
    if (invitee.member_id) {
      await connection.rollback();
      return jsonError("invite_already_member", 409);
    }
    if (!invitee.surname?.trim()) {
      await connection.rollback();
      return jsonError("invite_surname_required_for_member", 400);
    }

    const [existingMembers] = invitee.email
      ? await connection.execute<(RowDataPacket & { id: number })[]>(
          "SELECT id FROM members WHERE deleted_at IS NULL AND LOWER(email) = LOWER(?) LIMIT 1",
          [invitee.email],
        )
      : [[] as (RowDataPacket & { id: number })[], []];
    if (existingMembers[0]) {
      await connection.rollback();
      return jsonError("invite_email_member_exists", 409);
    }

    const [created] = await connection.execute<ResultSetHeader>(
      `INSERT INTO members (
         first_name, last_name, email, phone, status, birth_date,
         address, emergency_contact_name, emergency_contact_phone,
         created_by_user_id, created_by_name
       ) VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?)`,
      [
        invitee.first_name,
        invitee.surname,
        invitee.email,
        invitee.contact_number,
        invitee.birthday,
        invitee.address,
        invitee.contact_person,
        invitee.contact_person_number,
        auth.user.id,
        auth.user.displayName,
      ],
    );
    await connection.execute<ResultSetHeader>(
      "UPDATE invite_registrations SET member_id = ? WHERE id = ?",
      [created.insertId, id],
    );
    await connection.commit();
    return jsonOk({ memberId: created.insertId }, 201);
  } catch (error) {
    await connection.rollback();
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ER_DUP_ENTRY"
    ) {
      return jsonError("invite_email_member_exists", 409);
    }
    return jsonError("internal_error", 500);
  } finally {
    connection.release();
  }
}
