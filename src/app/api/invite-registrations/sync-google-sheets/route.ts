import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { z } from "zod";
import { db } from "@/lib/db";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { readGoogleSheetValues, GoogleSheetsError } from "@/lib/server/google-sheets";
import { hasModuleActionAccess } from "@/lib/server/module-access";
import { synchronizeEventStatuses } from "@/lib/server/events";
import { requireSession } from "@/lib/server/session";
import { inviteRegistrationSchema } from "@/lib/validation/invite-registration";
import { memberCreateSchema } from "@/lib/validation/member";

const MAX_SPREADSHEETS = 10;
const MAX_ROWS_PER_SPREADSHEET = 500;
const syncSchema = z.object({ eventId: z.number().int().positive() });
const memberStatuses = new Set(["active", "inactive", "abroad", "other"]);

type InviteSheetRecord = z.infer<typeof inviteRegistrationSchema>;
type MemberSheetRecord = {
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  memberGroup: "youth" | "adult" | null;
  gender: "female" | "male" | "prefer_not_to_say" | null;
  birthDate: string | null;
  address: string | null;
  emergencyContactName: string | null;
  emergencyContactRelationship: string | null;
  emergencyContactPhone: string | null;
  memberSinceYear: number | null;
  savedDate: string | null;
  baptismDate: string | null;
  invitedByName: string | null;
  status: "active" | "inactive" | "abroad" | "other" | null;
};

interface EventRow extends RowDataPacket {
  id: number;
  title: string;
  starts_at: string;
  status: string;
}

interface ExistingMemberRow extends RowDataPacket {
  id: number;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  member_group: "youth" | "adult" | null;
  gender: "female" | "male" | "prefer_not_to_say" | null;
  birth_date: string | null;
  address: string | null;
  emergency_contact_name: string | null;
  emergency_contact_relationship: string | null;
  emergency_contact_phone: string | null;
  member_since_year: number | null;
  saved_date: string | null;
  baptism_date: string | null;
  invited_by_member_id: number | null;
  status: MemberSheetRecord["status"];
}

function normalizeHeader(value: unknown) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function cellText(value: unknown) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
}

function headersFor(values: unknown[]) {
  const headers = new Map<string, number[]>();
  values.forEach((value, index) => {
    const key = normalizeHeader(value);
    if (key) headers.set(key, [...(headers.get(key) ?? []), index]);
  });
  return headers;
}

function valueAt(row: unknown[], headers: Map<string, number[]>, names: string[], occurrence = 0) {
  for (const name of names) {
    const index = headers.get(normalizeHeader(name))?.[occurrence];
    if (index !== undefined) return row[index];
  }
  return undefined;
}

function dateValue(value: unknown) {
  const text = cellText(value);
  if (!text) return null;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const dayFirst = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text);
  if (!iso && !dayFirst) return text;
  const year = Number(iso?.[1] ?? dayFirst?.[3]);
  const month = Number(iso?.[2] ?? dayFirst?.[2]);
  const day = Number(iso?.[3] ?? dayFirst?.[1]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return text;
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function personKey(firstName: string, surname: string | null) {
  return `${firstName.trim().toLowerCase()}|${(surname ?? "").trim().toLowerCase()}`;
}

function emailKey(email: string | null) {
  return email?.trim().toLowerCase() ?? "";
}

function inviterKey(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function parseInviteRow(row: unknown[], headers: Map<string, number[]>): InviteSheetRecord {
  const contactNumberHeaders = headers.get("contactnumber") ?? [];
  const parsed = inviteRegistrationSchema.safeParse({
    firstName: cellText(valueAt(row, headers, ["First name", "Given name"])),
    surname: cellText(valueAt(row, headers, ["Surname", "Last name"])),
    invitedBy: cellText(valueAt(row, headers, ["Invited by", "Inviter"])),
    facebookInfo: cellText(valueAt(row, headers, ["Facebook link or name", "Facebook info"])),
    birthday: dateValue(valueAt(row, headers, ["Birthday", "Birth date"])),
    address: cellText(valueAt(row, headers, ["Address"])),
    contactNumber: cellText(valueAt(row, headers, ["Contact number", "Phone", "Mobile"])),
    email: cellText(valueAt(row, headers, ["Email", "Email address"])),
    contactPerson: cellText(valueAt(row, headers, ["Contact name", "Contact person"])),
    contactPersonNumber: cellText(
      valueAt(row, headers, ["Emergency contact number", "Contact person number"]) ||
        (contactNumberHeaders.length > 1 ? row[contactNumberHeaders[1]] : undefined),
    ),
  });
  if (!parsed.success) throw new Error("invite_google_invalid_rows");
  return parsed.data;
}

function parseMemberRow(row: unknown[], headers: Map<string, number[]>): MemberSheetRecord {
  const contactNumberHeaders = headers.get("contactnumber") ?? [];
  const rawStatus = cellText(valueAt(row, headers, ["Status"])).toLowerCase();
  const memberSince = cellText(valueAt(row, headers, ["Member since (year)", "Member since year"]));
  const rawGroup = cellText(valueAt(row, headers, ["Age group", "Member group"])).toLowerCase();
  const rawGender = cellText(valueAt(row, headers, ["Gender"]))
    .toLowerCase()
    .replace(/\s+/g, "_");
  const parsed = memberCreateSchema.safeParse({
    firstName: cellText(valueAt(row, headers, ["First name", "Given name"])),
    lastName: cellText(valueAt(row, headers, ["Last name", "Surname"])),
    email: cellText(valueAt(row, headers, ["Email", "Email address"])) || null,
    phone: cellText(valueAt(row, headers, ["Contact number", "Phone", "Mobile"])) || null,
    memberGroup: rawGroup ? rawGroup : null,
    gender: rawGender ? rawGender : null,
    birthDate: dateValue(valueAt(row, headers, ["Birthday", "Birth date", "Date of birth"])),
    address: cellText(valueAt(row, headers, ["Address"])) || null,
    emergencyContactName:
      cellText(valueAt(row, headers, ["Contact name", "Emergency contact name"])) || null,
    emergencyContactRelationship:
      cellText(valueAt(row, headers, ["Relationship", "Contact relationship"])) || null,
    emergencyContactPhone:
      cellText(
        valueAt(row, headers, ["Emergency contact number", "Emergency phone"]) ??
          (contactNumberHeaders.length > 1 ? row[contactNumberHeaders[1]] : undefined),
      ) || null,
    memberSinceYear: memberSince ? Number(memberSince) : null,
    savedDate: dateValue(valueAt(row, headers, ["Date saved", "Saved date"])),
    baptismDate: dateValue(valueAt(row, headers, ["Date baptized", "Baptism date"])),
    invitedByName:
      cellText(valueAt(row, headers, ["Invited by", "Inviter", "Invited by member"])) || null,
    ...(rawStatus && memberStatuses.has(rawStatus) ? { status: rawStatus } : {}),
  });
  if (!parsed.success || (rawStatus && !memberStatuses.has(rawStatus))) {
    throw new Error("member_google_invalid_rows");
  }
  return {
    firstName: parsed.data.firstName,
    lastName: parsed.data.lastName,
    email: parsed.data.email ?? null,
    phone: parsed.data.phone ?? null,
    memberGroup: parsed.data.memberGroup ?? null,
    gender: parsed.data.gender ?? null,
    birthDate: parsed.data.birthDate ?? null,
    address: parsed.data.address ?? null,
    emergencyContactName: parsed.data.emergencyContactName ?? null,
    emergencyContactRelationship: parsed.data.emergencyContactRelationship ?? null,
    emergencyContactPhone: parsed.data.emergencyContactPhone ?? null,
    memberSinceYear: parsed.data.memberSinceYear ?? null,
    savedDate: parsed.data.savedDate ?? null,
    baptismDate: parsed.data.baptismDate ?? null,
    invitedByName:
      cellText(valueAt(row, headers, ["Invited by", "Inviter", "Invited by member"])) || null,
    status: rawStatus ? parsed.data.status : null,
  };
}

export async function POST(request: Request) {
  const auth = await requireSession(["admin", "leader"], "invite_registrations", "create");
  if ("response" in auth) return auth.response;
  const parsedBody = await parseJson(request, syncSchema);
  if (!parsedBody.success) return parsedBody.response;

  const spreadsheetIds = (process.env.INVITE_GOOGLE_SPREADSHEET_IDS ?? "")
    .split(/[\s,;]+/)
    .map((id) => id.trim())
    .filter(Boolean);
  const range = process.env.INVITE_GOOGLE_SHEET_RANGE?.trim() || "Form Responses 1!A:Z";
  if (
    !spreadsheetIds.length ||
    spreadsheetIds.length > MAX_SPREADSHEETS ||
    !process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() ||
    !process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim()
  ) {
    return jsonError("invite_google_not_configured", 503);
  }

  try {
    await synchronizeEventStatuses();
    const [eventRows] = await db.execute<EventRow[]>(
      `SELECT id, title, DATE_FORMAT(starts_at, '%Y-%m-%d') AS starts_at, status
       FROM events WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
      [parsedBody.data.eventId],
    );
    const event = eventRows[0];
    if (!event || !["upcoming", "ongoing", "completed"].includes(event.status)) {
      return jsonError("invite_gathering_not_found", 400);
    }

    const inviteRecords = new Map<string, InviteSheetRecord>();
    const memberRecords = new Map<string, MemberSheetRecord>();
    for (const spreadsheetId of spreadsheetIds) {
      const values = await readGoogleSheetValues(spreadsheetId, range);
      if (values.length < 2) continue;
      if (values.length - 1 > MAX_ROWS_PER_SPREADSHEET) {
        return jsonError("member_file_rows", 400);
      }
      const headers = headersFor(values[0]);
      if (!headers.has("firstname") && !headers.has("givenname")) {
        return jsonError("member_google_headers_missing", 400);
      }
      if (!headers.has("lastname") && !headers.has("surname")) {
        return jsonError("member_google_headers_missing", 400);
      }
      for (const row of values.slice(1)) {
        const recordType = normalizeHeader(valueAt(row, headers, ["Record type"]));
        const firstName = cellText(valueAt(row, headers, ["First name", "Given name"]));
        const surname = cellText(valueAt(row, headers, ["Last name", "Surname"]));
        if (!firstName && !surname) continue;
        if (recordType === "invite" || recordType === "invites") {
          const record = parseInviteRow(row, headers);
          const key = emailKey(record.email) || personKey(record.firstName, record.surname);
          inviteRecords.set(key, record);
        } else if (!recordType || recordType === "member" || recordType === "members") {
          const record = parseMemberRow(row, headers);
          const key = emailKey(record.email) || personKey(record.firstName, record.lastName);
          memberRecords.set(key, record);
        } else {
          return jsonError("member_google_record_type_invalid", 400);
        }
      }
    }

    if (
      memberRecords.size > 0 &&
      !(["create", "update"] as const).every((action) =>
        hasModuleActionAccess(
          auth.user.role,
          auth.user.moduleOverrides,
          auth.user.moduleActionOverrides,
          "members",
          action,
        ),
      )
    ) {
      return jsonError("forbidden", 403);
    }
    if (!inviteRecords.size && !memberRecords.size) {
      return jsonOk({ imported: 0, updated: 0, skipped: 0, members: 0 });
    }

    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [existingMembers] = await connection.execute<ExistingMemberRow[]>(
        `SELECT id, first_name, last_name, email, phone,
                DATE_FORMAT(birth_date, '%Y-%m-%d') AS birth_date, address,
                emergency_contact_name, emergency_contact_relationship,
                emergency_contact_phone,
                member_group, gender,
                CAST(member_since_date AS UNSIGNED) AS member_since_year,
                DATE_FORMAT(saved_date, '%Y-%m-%d') AS saved_date,
                DATE_FORMAT(baptism_date, '%Y-%m-%d') AS baptism_date,
                invited_by_member_id,
                status
         FROM members WHERE deleted_at IS NULL`,
      );
      const byMemberEmail = new Map<string, ExistingMemberRow>();
      const byMemberName = new Map<string, ExistingMemberRow[]>();
      const byInviter = new Map<string, number[]>();
      for (const member of existingMembers) {
        if (member.email) byMemberEmail.set(emailKey(member.email), member);
        const key = personKey(member.first_name, member.last_name);
        byMemberName.set(key, [...(byMemberName.get(key) ?? []), member]);
        for (const identity of [
          `${member.first_name} ${member.last_name}`,
          member.first_name,
          member.email,
        ].filter((value): value is string => Boolean(value))) {
          const normalized = inviterKey(identity);
          byInviter.set(normalized, [...(byInviter.get(normalized) ?? []), member.id]);
        }
      }

      let membersAdded = 0;
      let membersUpdated = 0;
      let membersSkipped = 0;
      for (const record of memberRecords.values()) {
        const inviterMatches = record.invitedByName
          ? (byInviter.get(inviterKey(record.invitedByName)) ?? [])
          : [];
        const invitedByMemberId = inviterMatches.length === 1 ? inviterMatches[0] : null;
        const matches = byMemberName.get(personKey(record.firstName, record.lastName)) ?? [];
        const existing =
          (record.email ? byMemberEmail.get(emailKey(record.email)) : undefined) ??
          (matches.length === 1 ? matches[0] : undefined);
        let memberId: number;
        if (existing) {
          const next = {
            email: record.email ?? existing.email,
            phone: record.phone ?? existing.phone,
            memberGroup: record.memberGroup ?? existing.member_group,
            gender: record.gender ?? existing.gender,
            birthDate: record.birthDate ?? existing.birth_date,
            address: record.address ?? existing.address,
            emergencyContactName: record.emergencyContactName ?? existing.emergency_contact_name,
            emergencyContactRelationship:
              record.emergencyContactRelationship ?? existing.emergency_contact_relationship,
            emergencyContactPhone: record.emergencyContactPhone ?? existing.emergency_contact_phone,
            memberSinceYear: record.memberSinceYear ?? existing.member_since_year,
            savedDate: record.savedDate ?? existing.saved_date,
            baptismDate: record.baptismDate ?? existing.baptism_date,
            invitedByMemberId: invitedByMemberId ?? existing.invited_by_member_id,
            status: record.status ?? existing.status,
          };
          memberId = existing.id;
          if (
            existing.first_name === record.firstName &&
            existing.last_name === record.lastName &&
            existing.email === next.email &&
            existing.phone === next.phone &&
            existing.member_group === next.memberGroup &&
            existing.gender === next.gender &&
            existing.birth_date === next.birthDate &&
            existing.address === next.address &&
            existing.emergency_contact_name === next.emergencyContactName &&
            existing.emergency_contact_relationship === next.emergencyContactRelationship &&
            existing.emergency_contact_phone === next.emergencyContactPhone &&
            existing.member_since_year === next.memberSinceYear &&
            existing.saved_date === next.savedDate &&
            existing.baptism_date === next.baptismDate &&
            existing.invited_by_member_id === next.invitedByMemberId &&
            existing.status === next.status
          ) {
            membersSkipped += 1;
          } else {
            await connection.execute(
              `UPDATE members SET first_name = ?, last_name = ?, email = ?, phone = ?,
                 member_group = ?, gender = ?, birth_date = ?, address = ?, emergency_contact_name = ?,
                 emergency_contact_relationship = ?, emergency_contact_phone = ?,
                 member_since_date = ?, saved_date = ?, baptism_date = ?,
                 invited_by_member_id = ?, status = ?
               WHERE id = ?`,
              [
                record.firstName,
                record.lastName,
                next.email,
                next.phone,
                next.memberGroup,
                next.gender,
                next.birthDate,
                next.address,
                next.emergencyContactName,
                next.emergencyContactRelationship,
                next.emergencyContactPhone,
                next.memberSinceYear,
                next.savedDate,
                next.baptismDate,
                next.invitedByMemberId,
                next.status,
                memberId,
              ],
            );
            membersUpdated += 1;
          }
        } else {
          const [result] = await connection.execute<ResultSetHeader>(
            `INSERT INTO members (
              first_name, last_name, email, phone, status, birth_date, address,
              member_group, gender,
              emergency_contact_name, emergency_contact_relationship, emergency_contact_phone,
              member_since_date, saved_date, baptism_date, invited_by_member_id,
              created_by_user_id, created_by_name
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              record.firstName,
              record.lastName,
              record.email,
              record.phone,
              record.status ?? "active",
              record.birthDate,
              record.address,
              record.memberGroup,
              record.gender,
              record.emergencyContactName,
              record.emergencyContactRelationship,
              record.emergencyContactPhone,
              record.memberSinceYear,
              record.savedDate,
              record.baptismDate,
              invitedByMemberId,
              auth.user.id,
              auth.user.displayName,
            ],
          );
          memberId = result.insertId;
          membersAdded += 1;
        }
        await connection.execute<ResultSetHeader>(
          `INSERT INTO member_event_registrations
            (member_id, event_id, created_by_user_id, created_by_name)
           VALUES (?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE deleted_at = NULL, deleted_by_user_id = NULL`,
          [memberId, event.id, auth.user.id, auth.user.displayName],
        );
      }

      let inviteAdded = 0;
      let inviteUpdated = 0;
      let inviteSkipped = 0;
      for (const record of inviteRecords.values()) {
        let [matches] = await connection.execute<(RowDataPacket & { id: number })[]>(
          record.email
            ? "SELECT id FROM invite_registrations WHERE deleted_at IS NULL AND LOWER(email) = LOWER(?) ORDER BY id LIMIT 1 FOR UPDATE"
            : `SELECT id FROM invite_registrations
               WHERE deleted_at IS NULL AND LOWER(TRIM(first_name)) = LOWER(TRIM(?))
                 AND LOWER(TRIM(COALESCE(surname, ''))) = LOWER(TRIM(COALESCE(?, '')))
               ORDER BY id LIMIT 1 FOR UPDATE`,
          record.email ? [record.email] : [record.firstName, record.surname],
        );
        let inviteeId = matches[0]?.id;
        if (inviteeId) {
          await connection.execute(
            `UPDATE invite_registrations SET
              first_name = ?, surname = ?, invited_by = COALESCE(?, invited_by),
              facebook_info = COALESCE(?, facebook_info), birthday = COALESCE(?, birthday),
              address = COALESCE(?, address), contact_number = COALESCE(?, contact_number),
              email = COALESCE(?, email), contact_person = COALESCE(?, contact_person),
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
          inviteUpdated += 1;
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
          inviteAdded += 1;
        }

        const [[existingHistory]] = await connection.execute<RowDataPacket[]>(
          `SELECT id FROM invite_registration_history
             WHERE invite_registration_id = ? AND deleted_at IS NULL AND activity_type = 'event_invitation'
             AND event_id = ? LIMIT 1`,
          [inviteeId, event.id],
        );
        if (existingHistory) {
          inviteSkipped += 1;
          continue;
        }
        await connection.execute(
          `INSERT INTO invite_registration_history (
            invite_registration_id, activity_type, event_id, activity_name, activity_date,
            created_by_user_id, created_by_name
          ) VALUES (?, 'event_invitation', ?, ?, ?, ?, ?)`,
          [inviteeId, event.id, event.title, event.starts_at, auth.user.id, auth.user.displayName],
        );
      }

      await connection.commit();
      return jsonOk({
        imported: inviteAdded,
        updated: inviteUpdated,
        skipped: inviteSkipped,
        members: membersAdded,
        membersUpdated,
        membersSkipped,
      });
    } catch (error) {
      await connection.rollback().catch(() => undefined);
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "ER_DUP_ENTRY"
      ) {
        return jsonError("member_import_duplicates", 409);
      }
      return jsonError("internal_error", 500);
    } finally {
      connection.release();
    }
  } catch (error) {
    if (error instanceof GoogleSheetsError) {
      if (error.status === 404) return jsonError("member_google_sheet_not_found", 502);
      if (error.status === 403) return jsonError("member_google_access_denied", 502);
      if (error.status === 400) return jsonError("member_google_range_invalid", 502);
      return jsonError("member_google_sync_failed", 502);
    }
    if (error instanceof Error && error.message.startsWith("member_google_")) {
      return jsonError(error.message, 400);
    }
    if (error instanceof Error && error.message === "invite_google_invalid_rows") {
      return jsonError("invite_google_invalid_rows", 400);
    }
    return jsonError("member_google_sync_failed", 502);
  }
}
