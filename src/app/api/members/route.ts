import type { ResultSetHeader } from "mysql2";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/server/session";
import { buildMemberWhere } from "@/lib/server/member-query";
import { findMember, isDuplicateEmail, toMember, type MemberRow } from "@/lib/server/members";
import { jsonError, jsonOk, jsonValidationError, parseJson } from "@/lib/server/http";
import { memberCreateSchema, memberListQuerySchema } from "@/lib/validation/member";
import { canSendMail, sendMemberIdEmail } from "@/lib/server/email";
import { formatMemberId } from "@/lib/member-id";

const memberCreateRequestSchema = memberCreateSchema
  .extend({ sendMemberIdEmail: z.boolean().optional().default(false) })
  .refine((member) => !member.sendMemberIdEmail || Boolean(member.email), {
    path: ["email"],
    message: "Enter an email address to send the member ID.",
  });

export async function GET(request: Request) {
  const auth = await requireSession(undefined, "members");
  if ("response" in auth) return auth.response;

  const url = new URL(request.url);
  const parsed = memberListQuerySchema.safeParse({
    q: url.searchParams.get("q") ?? undefined,
    status: url.searchParams.get("status") ?? undefined,
  });
  if (!parsed.success) return jsonValidationError(parsed.error, "invalid_query");

  try {
    const where = buildMemberWhere(parsed.data);
    const [rows] = await db.execute<MemberRow[]>(
      `SELECT m.id, m.first_name, m.last_name, m.email, m.phone, m.profile_image_key,
              m.status, m.member_group, m.gender,
              p.name AS church_position, m.church_position_id,
              m.preferred_name,
              DATE_FORMAT(m.birth_date, '%Y-%m-%d') AS birth_date, m.address,
              m.emergency_contact_name, m.emergency_contact_relationship,
              m.emergency_contact_phone, m.staff_notes,
              CAST(m.member_since_date AS UNSIGNED) AS member_since_year,
              DATE_FORMAT(m.saved_date, '%Y-%m-%d') AS saved_date,
              DATE_FORMAT(m.baptism_date, '%Y-%m-%d') AS baptism_date,
              m.invited_by_member_id, m.created_by_name, m.created_at, m.updated_at
       FROM members m
       LEFT JOIN church_positions p ON p.id = m.church_position_id
       WHERE m.deleted_at IS NULL${where.sql ? ` AND ${where.sql.replace(/^WHERE\s*/, "").replace(/\b(status|first_name|last_name|email|id)\b/g, "m.$1")}` : ""}
       ORDER BY m.updated_at DESC, m.created_at DESC, m.id DESC
       LIMIT 500`,
      where.values,
    );
    return jsonOk({
      members: rows.map(toMember),
      truncated: rows.length === 500,
    });
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function POST(request: Request) {
  const auth = await requireSession(["admin", "leader"], "members", "create");
  if ("response" in auth) return auth.response;

  const parsed = await parseJson(request, memberCreateRequestSchema);
  if (!parsed.success) return parsed.response;

  const member = parsed.data;
  try {
    if (member.invitedByMemberId) {
      const [inviterRows] = await db.execute<MemberRow[]>(
        "SELECT id FROM members WHERE id = ? AND deleted_at IS NULL LIMIT 1",
        [member.invitedByMemberId],
      );
      if (!inviterRows[0]) return jsonError("inviter_not_found", 400);
    }
    if (member.churchPositionId) {
      const [rows] = await db.execute<(import("mysql2").RowDataPacket & { id: number })[]>(
        "SELECT id FROM church_positions WHERE id = ? AND is_active = 1 LIMIT 1",
        [member.churchPositionId],
      );
      if (!rows[0]) return jsonError("position_not_found", 400);
    }
    const [result] = await db.execute<ResultSetHeader>(
      `INSERT INTO members (
         first_name, last_name, email, phone, status, member_group, gender, church_position_id, preferred_name, birth_date,
         address, emergency_contact_name, emergency_contact_relationship,
         emergency_contact_phone, staff_notes, member_since_date, saved_date,
         baptism_date, invited_by_member_id, created_by_user_id, created_by_name
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        member.firstName,
        member.lastName,
        member.email ?? null,
        member.phone ?? null,
        member.status,
        member.memberGroup ?? null,
        member.gender ?? null,
        member.churchPositionId ?? null,
        member.preferredName ?? null,
        member.birthDate ?? null,
        member.address ?? null,
        member.emergencyContactName ?? null,
        member.emergencyContactRelationship ?? null,
        member.emergencyContactPhone ?? null,
        member.staffNotes ?? null,
        member.memberSinceYear ?? null,
        member.savedDate ?? null,
        member.baptismDate ?? null,
        member.invitedByMemberId ?? null,
        auth.user.id,
        auth.user.displayName,
      ],
    );
    const id = result.insertId;
    const created = await findMember(id);
    if (!created) return jsonError("internal_error", 500);
    let emailStatus: "not_requested" | "sent" | "not_configured" | "failed" = "not_requested";
    if (member.sendMemberIdEmail && created.email) {
      if (!canSendMail()) {
        emailStatus = "not_configured";
      } else {
        try {
          await sendMemberIdEmail({
            to: created.email,
            name: `${created.firstName} ${created.lastName}`,
            memberId: formatMemberId(created.id),
          });
          emailStatus = "sent";
        } catch {
          emailStatus = "failed";
        }
      }
    }
    return jsonOk({ member: created, emailStatus }, 201);
  } catch (error) {
    if (isDuplicateEmail(error)) return jsonError("email_already_exists", 409);
    return jsonError("internal_error", 500);
  }
}
