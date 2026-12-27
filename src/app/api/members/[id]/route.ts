import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/server/session";
import { findMember, isDuplicateEmail } from "@/lib/server/members";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { memberUpdateSchema } from "@/lib/validation/member";
import { canSendMail, sendMemberIdEmail } from "@/lib/server/email";
import { formatMemberId } from "@/lib/member-id";

const memberUpdateRequestSchema = memberUpdateSchema.extend({
  sendMemberIdEmail: z.boolean().optional().default(false),
});

type RouteContext = { params: Promise<{ id: string }> };

async function parseId(context: RouteContext): Promise<number | null> {
  const { id } = await context.params;
  if (!/^[1-9]\d*$/.test(id)) return null;
  const numericId = Number(id);
  return Number.isSafeInteger(numericId) ? numericId : null;
}

export async function GET(_request: Request, context: RouteContext) {
  const auth = await requireSession(undefined, "members");
  if ("response" in auth) return auth.response;
  const id = await parseId(context);
  if (!id) return jsonError("not_found", 404);
  try {
    const member = await findMember(id);
    if (!member) return jsonError("not_found", 404);
    const [[history], [memberHistory]] = await Promise.all([
      db.execute<
        (RowDataPacket & {
          id: number;
          activity_type: "event_invitation" | "personal_follow_up";
          activity_name: string;
          activity_date: string | null;
          notes: string | null;
          created_by_name: string;
          created_at: string;
        })[]
      >(
        `SELECT history.id, history.activity_type, history.activity_name,
              DATE_FORMAT(history.activity_date, '%Y-%m-%d') AS activity_date,
              history.notes, history.created_by_name,
              DATE_FORMAT(history.created_at, '%Y-%m-%d %H:%i:%s') AS created_at
       FROM invite_registrations invitee
       INNER JOIN invite_registration_history history
         ON history.invite_registration_id = invitee.id
       WHERE invitee.member_id = ? AND invitee.deleted_at IS NULL AND history.deleted_at IS NULL
       ORDER BY history.activity_date DESC, history.created_at DESC, history.id DESC`,
        [id],
      ),
      db.execute<
        (RowDataPacket & {
          id: number;
          activity_type: "gathering_registration" | "follow_up";
          activity_name: string;
          activity_date: string | null;
          notes: string | null;
          next_follow_up_date: string | null;
          created_by_name: string;
          created_at: string;
        })[]
      >(
        `SELECT history.id, 'follow_up' AS activity_type,
                COALESCE(history.shepherding_type_name, type.name, 'Member follow-up') AS activity_name,
                DATE_FORMAT(history.created_at, '%Y-%m-%d') AS activity_date,
                history.action_note AS notes,
                DATE_FORMAT(history.next_follow_up_date, '%Y-%m-%d') AS next_follow_up_date,
                history.created_by_name,
                DATE_FORMAT(history.created_at, '%Y-%m-%d %H:%i:%s') AS created_at
         FROM member_followups history
         LEFT JOIN member_shepherding_types type ON type.id = history.shepherding_type_id
         WHERE history.member_id = ?
         UNION ALL
         SELECT registration.id, 'gathering_registration' AS activity_type,
                event.title AS activity_name,
                DATE_FORMAT(event.starts_at, '%Y-%m-%d') AS activity_date,
                NULL AS notes, NULL AS next_follow_up_date,
                registration.created_by_name,
                DATE_FORMAT(registration.created_at, '%Y-%m-%d %H:%i:%s') AS created_at
         FROM member_event_registrations registration
         INNER JOIN events event ON event.id = registration.event_id
         WHERE registration.member_id = ? AND registration.deleted_at IS NULL AND event.deleted_at IS NULL
         ORDER BY created_at DESC, id DESC`,
        [id, id],
      ),
    ]);
    return jsonOk({
      member,
      inviteHistory: history.map((item) => ({
        id: item.id,
        activityType: item.activity_type,
        activityName: item.activity_name,
        activityDate: item.activity_date,
        notes: item.notes,
        recordedBy: item.created_by_name,
        recordedAt: item.created_at,
      })),
      memberHistory: memberHistory.map((item) => ({
        id: item.id,
        activityType: item.activity_type,
        activityName: item.activity_name,
        activityDate: item.activity_date,
        notes: item.notes,
        nextFollowUpDate: item.next_follow_up_date,
        recordedBy: item.created_by_name,
        recordedAt: item.created_at,
      })),
    });
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSession(["admin", "leader"], "members", "update");
  if ("response" in auth) return auth.response;
  const id = await parseId(context);
  if (!id) return jsonError("not_found", 404);
  const parsed = await parseJson(request, memberUpdateRequestSchema);
  if (!parsed.success) return parsed.response;

  const columnByField = {
    firstName: "first_name",
    lastName: "last_name",
    email: "email",
    phone: "phone",
    status: "status",
    memberGroup: "member_group",
    gender: "gender",
    churchPositionId: "church_position_id",
    savedDate: "saved_date",
    preferredName: "preferred_name",
    birthDate: "birth_date",
    address: "address",
    emergencyContactName: "emergency_contact_name",
    emergencyContactRelationship: "emergency_contact_relationship",
    emergencyContactPhone: "emergency_contact_phone",
    staffNotes: "staff_notes",
    memberSinceYear: "member_since_date",
    baptismDate: "baptism_date",
    invitedByMemberId: "invited_by_member_id",
  } as const;
  const assignments: string[] = [];
  const values: (string | number | null)[] = [];
  for (const [field, column] of Object.entries(columnByField)) {
    if (Object.hasOwn(parsed.data, field)) {
      assignments.push(`${column} = ?`);
      values.push(parsed.data[field as keyof typeof columnByField] ?? null);
    }
  }

  if (parsed.data.invitedByMemberId === id) {
    return jsonError("invalid_inviter", 400);
  }
  if (parsed.data.invitedByMemberId) {
    const [inviterRows] = await db.execute<(RowDataPacket & { id: number })[]>(
      "SELECT id FROM members WHERE id = ? AND deleted_at IS NULL LIMIT 1",
      [parsed.data.invitedByMemberId],
    );
    if (!inviterRows[0]) return jsonError("inviter_not_found", 400);
  }
  if (parsed.data.churchPositionId) {
    const [rows] = await db.execute<(RowDataPacket & { id: number })[]>(
      "SELECT id FROM church_positions WHERE id = ? AND is_active = 1 LIMIT 1",
      [parsed.data.churchPositionId],
    );
    if (!rows[0]) return jsonError("position_not_found", 400);
  }
  try {
    if (assignments.length === 0 && !parsed.data.sendMemberIdEmail) {
      return jsonError("invalid_request", 400);
    }
    if (assignments.length > 0) {
      values.push(id);
      const [result] = await db.execute<ResultSetHeader>(
        `UPDATE members SET ${assignments.join(", ")} WHERE id = ? AND deleted_at IS NULL`,
        values,
      );
      if (!result.affectedRows) return jsonError("not_found", 404);
    }
    const member = await findMember(id);
    if (!member) return jsonError("not_found", 404);
    let emailStatus: "not_requested" | "sent" | "not_configured" | "failed" | "no_email" =
      "not_requested";
    if (parsed.data.sendMemberIdEmail) {
      if (!member.email) {
        emailStatus = "no_email";
      } else if (!canSendMail()) {
        emailStatus = "not_configured";
      } else {
        try {
          await sendMemberIdEmail({
            to: member.email,
            name: `${member.firstName} ${member.lastName}`,
            memberId: formatMemberId(member.id),
          });
          emailStatus = "sent";
        } catch {
          emailStatus = "failed";
        }
      }
    }
    return jsonOk({ member, emailStatus });
  } catch (error) {
    if (isDuplicateEmail(error)) return jsonError("email_already_exists", 409);
    return jsonError("internal_error", 500);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSession(["admin"], "members", "delete");
  if ("response" in auth) return auth.response;
  const id = await parseId(context);
  if (!id) return jsonError("not_found", 404);
  try {
    const [result] = await db.execute<ResultSetHeader>(
      "UPDATE members SET deleted_at = NOW(3), deleted_by_user_id = ? WHERE id = ? AND deleted_at IS NULL",
      [auth.user.id, id],
    );
    return result.affectedRows ? new Response(null, { status: 204 }) : jsonError("not_found", 404);
  } catch {
    return jsonError("internal_error", 500);
  }
}
