import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { z } from "zod";
import { inviteRegistrationSchema } from "@/lib/validation/invite-registration";

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireSession(["admin", "leader"], "invite_registrations", "delete");
  if ("response" in auth) return auth.response;
  const { id: rawId } = await params;
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id < 1) return jsonError("invite_registration_not_found", 404);
  try {
    const [result] = await db.execute<ResultSetHeader>(
      "UPDATE invite_registrations SET deleted_at = NOW(3), deleted_by_user_id = ? WHERE id = ? AND deleted_at IS NULL",
      [auth.user.id, id],
    );
    if (!result.affectedRows) return jsonError("invite_registration_not_found", 404);
    return jsonOk({ deleted: true });
  } catch {
    return jsonError("internal_error", 500);
  }
}

const updateInviteSchema = inviteRegistrationSchema.extend({
  mergeIntoId: z.number().int().positive().nullable().optional(),
});

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireSession(["admin", "leader"], "invite_registrations", "update");
  if ("response" in auth) return auth.response;

  const { id: rawId } = await params;
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id < 1) return jsonError("invite_registration_not_found", 404);
  const parsed = await parseJson(request, updateInviteSchema);
  if (!parsed.success) return parsed.response;
  if (parsed.data.mergeIntoId != null) {
    const deleteAuth = await requireSession(["admin", "leader"], "invite_registrations", "delete");
    if ("response" in deleteAuth) return deleteAuth.response;
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [sourceRows] = await connection.execute<
      (RowDataPacket & { id: number; member_id: number | null })[]
    >(
      "SELECT id, member_id FROM invite_registrations WHERE id = ? AND deleted_at IS NULL FOR UPDATE",
      [id],
    );
    const source = sourceRows[0];
    if (!source) {
      await connection.rollback();
      return jsonError("invite_registration_not_found", 404);
    }

    const mergeIntoId = parsed.data.mergeIntoId ?? null;
    if (!mergeIntoId) {
      const [matches] = await connection.execute<(RowDataPacket & { id: number })[]>(
        `SELECT id FROM invite_registrations
         WHERE id <> ? AND deleted_at IS NULL AND LOWER(TRIM(first_name)) = LOWER(TRIM(?))
           AND LOWER(TRIM(COALESCE(surname, ''))) = LOWER(TRIM(COALESCE(?, '')))
         ORDER BY id LIMIT 1`,
        [id, parsed.data.firstName, parsed.data.surname],
      );
      if (matches[0]) {
        await connection.rollback();
        return jsonError("invite_duplicate_name_requires_merge", 409);
      }
      await connection.execute(
        `UPDATE invite_registrations SET
          first_name = ?, surname = ?, invited_by = ?, facebook_info = ?, birthday = ?,
          address = ?, contact_number = ?, email = ?, contact_person = ?, contact_person_number = ?
        WHERE id = ?`,
        [
          parsed.data.firstName,
          parsed.data.surname,
          parsed.data.invitedBy,
          parsed.data.facebookInfo,
          parsed.data.birthday,
          parsed.data.address,
          parsed.data.contactNumber,
          parsed.data.email,
          parsed.data.contactPerson,
          parsed.data.contactPersonNumber,
          id,
        ],
      );
      await connection.commit();
      return jsonOk({ updated: true, merged: false });
    }

    if (mergeIntoId === id) {
      await connection.rollback();
      return jsonError("invite_merge_target_invalid", 400);
    }
    const [targetRows] = await connection.execute<
      (RowDataPacket & { id: number; member_id: number | null })[]
    >(
      "SELECT id, member_id FROM invite_registrations WHERE id = ? AND deleted_at IS NULL FOR UPDATE",
      [mergeIntoId],
    );
    const target = targetRows[0];
    if (!target) {
      await connection.rollback();
      return jsonError("invite_merge_target_not_found", 404);
    }
    if (source.member_id && target.member_id && source.member_id !== target.member_id) {
      await connection.rollback();
      return jsonError("invite_merge_members_conflict", 409);
    }

    await connection.execute(
      `DELETE duplicate_history FROM invite_registration_history duplicate_history
       INNER JOIN invite_registration_history retained_history
         ON retained_history.id < duplicate_history.id
        AND retained_history.invite_registration_id IN (?, ?)
        AND duplicate_history.activity_type = retained_history.activity_type
        AND duplicate_history.activity_date <=> retained_history.activity_date
        AND (
          (duplicate_history.activity_type = 'event_invitation'
            AND duplicate_history.event_id <=> retained_history.event_id)
          OR (duplicate_history.activity_type = 'personal_follow_up'
            AND duplicate_history.activity_name = retained_history.activity_name
            AND duplicate_history.notes <=> retained_history.notes)
        )
       WHERE duplicate_history.invite_registration_id IN (?, ?)`,
      [id, mergeIntoId, id, mergeIntoId],
    );
    await connection.execute(
      "UPDATE invite_registration_history SET invite_registration_id = ? WHERE invite_registration_id = ?",
      [mergeIntoId, id],
    );
    if (source.member_id && !target.member_id) {
      await connection.execute("UPDATE invite_registrations SET member_id = NULL WHERE id = ?", [
        id,
      ]);
      await connection.execute("UPDATE invite_registrations SET member_id = ? WHERE id = ?", [
        source.member_id,
        mergeIntoId,
      ]);
    }
    await connection.execute(
      "UPDATE invite_registrations SET first_name = ?, surname = ? WHERE id = ? AND deleted_at IS NULL",
      [parsed.data.firstName, parsed.data.surname, mergeIntoId],
    );
    await connection.execute(
      "UPDATE invite_registrations SET deleted_at = NOW(3), deleted_by_user_id = ? WHERE id = ? AND deleted_at IS NULL",
      [auth.user.id, id],
    );
    await connection.commit();
    return jsonOk({ updated: true, merged: true, mergedIntoId: mergeIntoId });
  } catch {
    await connection.rollback();
    return jsonError("internal_error", 500);
  } finally {
    connection.release();
  }
}
