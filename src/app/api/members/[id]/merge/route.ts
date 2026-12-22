import type { RowDataPacket } from "mysql2";
import { z } from "zod";
import { db } from "@/lib/db";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { removeProfileImage } from "@/lib/server/profile-images";
import { requireSession } from "@/lib/server/session";

const mergeSchema = z.object({ mergeIntoId: z.number().int().positive() });

interface MemberMergeRow extends RowDataPacket {
  id: number;
  profile_image_key: string | null;
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireSession(["admin"], "members", "update");
  if ("response" in auth) return auth.response;
  const deleteAuth = await requireSession(["admin"], "members", "delete");
  if ("response" in deleteAuth) return deleteAuth.response;

  const { id: rawId } = await params;
  const sourceId = Number(rawId);
  if (!Number.isSafeInteger(sourceId) || sourceId < 1) return jsonError("not_found", 404);
  const parsed = await parseJson(request, mergeSchema);
  if (!parsed.success) return parsed.response;
  const targetId = parsed.data.mergeIntoId;
  if (sourceId === targetId) return jsonError("member_merge_target_invalid", 400);

  const connection = await db.getConnection();
  let sourceImageKey: string | null = null;
  let transferredProfileImage = false;
  try {
    await connection.beginTransaction();
    const [members] = await connection.execute<MemberMergeRow[]>(
      `SELECT id, profile_image_key FROM members
       WHERE id IN (?, ?) ORDER BY id FOR UPDATE`,
      [sourceId, targetId],
    );
    const source = members.find((member) => member.id === sourceId);
    const target = members.find((member) => member.id === targetId);
    if (!source || !target) {
      await connection.rollback();
      return jsonError("not_found", 404);
    }
    sourceImageKey = source.profile_image_key;

    const [linkedAccounts] = await connection.execute<
      (RowDataPacket & { id: number; member_id: number })[]
    >(
      `SELECT id, member_id FROM users
       WHERE member_id IN (?, ?) ORDER BY id FOR UPDATE`,
      [sourceId, targetId],
    );
    if (linkedAccounts.length > 1) {
      await connection.rollback();
      return jsonError("member_merge_account_conflict", 409);
    }

    await connection.execute(
      `UPDATE members AS retained
       INNER JOIN members AS duplicate ON duplicate.id = ?
       SET retained.email = COALESCE(NULLIF(retained.email, ''), duplicate.email),
           retained.phone = COALESCE(NULLIF(retained.phone, ''), duplicate.phone),
           retained.member_group = COALESCE(retained.member_group, duplicate.member_group),
           retained.gender = COALESCE(retained.gender, duplicate.gender),
           retained.church_position_id = COALESCE(retained.church_position_id, duplicate.church_position_id),
           retained.preferred_name = COALESCE(NULLIF(retained.preferred_name, ''), duplicate.preferred_name),
           retained.birth_date = COALESCE(retained.birth_date, duplicate.birth_date),
           retained.address = COALESCE(NULLIF(retained.address, ''), duplicate.address),
           retained.emergency_contact_name = COALESCE(NULLIF(retained.emergency_contact_name, ''), duplicate.emergency_contact_name),
           retained.emergency_contact_relationship = COALESCE(NULLIF(retained.emergency_contact_relationship, ''), duplicate.emergency_contact_relationship),
           retained.emergency_contact_phone = COALESCE(NULLIF(retained.emergency_contact_phone, ''), duplicate.emergency_contact_phone),
           retained.staff_notes = COALESCE(NULLIF(retained.staff_notes, ''), duplicate.staff_notes),
           retained.member_since_date = COALESCE(retained.member_since_date, duplicate.member_since_date),
           retained.saved_date = COALESCE(retained.saved_date, duplicate.saved_date),
           retained.baptism_date = COALESCE(retained.baptism_date, duplicate.baptism_date),
           retained.profile_image_key = COALESCE(retained.profile_image_key, duplicate.profile_image_key),
           retained.invited_by_member_id = CASE
             WHEN retained.invited_by_member_id IS NULL AND duplicate.invited_by_member_id <> retained.id
               THEN duplicate.invited_by_member_id
             ELSE retained.invited_by_member_id
           END
       WHERE retained.id = ?`,
      [sourceId, targetId],
    );
    transferredProfileImage = !target.profile_image_key && Boolean(source.profile_image_key);

    await connection.execute(
      `INSERT IGNORE INTO member_event_registrations
        (member_id, event_id, created_by_user_id, created_by_name, created_at)
       SELECT ?, event_id, created_by_user_id, created_by_name, created_at
       FROM member_event_registrations WHERE member_id = ?`,
      [targetId, sourceId],
    );
    await connection.execute("DELETE FROM member_event_registrations WHERE member_id = ?", [
      sourceId,
    ]);

    await connection.execute(
      `INSERT IGNORE INTO attendance_present (session_id, member_id, marked_by_user_id, marked_by_name)
       SELECT session_id, ?, marked_by_user_id, marked_by_name
       FROM attendance_present WHERE member_id = ?`,
      [targetId, sourceId],
    );
    await connection.execute("DELETE FROM attendance_present WHERE member_id = ?", [sourceId]);

    await connection.execute(
      `INSERT IGNORE INTO ministry_members (ministry_id, member_id)
       SELECT ministry_id, ? FROM ministry_members WHERE member_id = ?`,
      [targetId, sourceId],
    );
    await connection.execute("DELETE FROM ministry_members WHERE member_id = ?", [sourceId]);
    await connection.execute(
      "UPDATE ministries SET leader_member_id = ? WHERE leader_member_id = ?",
      [targetId, sourceId],
    );

    await connection.execute("UPDATE member_followups SET member_id = ? WHERE member_id = ?", [
      targetId,
      sourceId,
    ]);
    await connection.execute("UPDATE invite_registrations SET member_id = ? WHERE member_id = ?", [
      targetId,
      sourceId,
    ]);
    await connection.execute(
      `UPDATE members SET invited_by_member_id = ?
       WHERE invited_by_member_id = ? AND id <> ?`,
      [targetId, sourceId, targetId],
    );
    await connection.execute(
      "UPDATE members SET invited_by_member_id = NULL WHERE id = ? AND invited_by_member_id = ?",
      [targetId, sourceId],
    );
    if (linkedAccounts[0]?.member_id === sourceId) {
      await connection.execute("UPDATE users SET member_id = ? WHERE id = ?", [
        targetId,
        linkedAccounts[0].id,
      ]);
    }

    await connection.execute("DELETE FROM members WHERE id = ?", [sourceId]);
    await connection.commit();

    if (sourceImageKey && !transferredProfileImage) {
      await removeProfileImage(sourceImageKey).catch(() => undefined);
    }
    return jsonOk({ merged: true, mergedIntoId: targetId });
  } catch {
    await connection.rollback().catch(() => undefined);
    return jsonError("internal_error", 500);
  } finally {
    connection.release();
  }
}
