import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/server/http";
import { readGoogleSheetValues, GoogleSheetsError } from "@/lib/server/google-sheets";
import { hasModuleActionAccess } from "@/lib/server/module-access";
import { requireSession } from "@/lib/server/session";
import { memberCreateSchema } from "@/lib/validation/member";
import { parseMemberId } from "@/lib/member-id";

const MAX_SPREADSHEETS = 10;
const MAX_ROWS_PER_SPREADSHEET = 500;
const MEMBER_STATUSES = new Set(["active", "inactive", "abroad", "other"]);

type MemberSheetRecord = {
  memberId: number | null;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  birthDate: string | null;
  address: string | null;
  emergencyContactName: string | null;
  emergencyContactRelationship: string | null;
  emergencyContactPhone: string | null;
  memberSinceYear: number | null;
  savedDate: string | null;
  baptismDate: string | null;
  invitedByName: string | null;
  invitedByMemberId: number | null;
  status: "active" | "inactive" | "abroad" | "other" | null;
};

class MemberSheetValidationError extends Error {
  constructor(readonly details: { field: string; message: string }[]) {
    super("member_google_invalid_rows");
  }
}

interface ExistingMemberRow extends RowDataPacket {
  id: number;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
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

function normalizeHeader(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function cellString(value: unknown) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
}

function birthdayValue(value: unknown) {
  const text = cellString(value);
  if (!text) return null;
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const dayFirstMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text);
  const year = isoMatch ? Number(isoMatch[1]) : Number(dayFirstMatch?.[3]);
  const month = isoMatch ? Number(isoMatch[2]) : Number(dayFirstMatch?.[2]);
  const day = isoMatch ? Number(isoMatch[3]) : Number(dayFirstMatch?.[1]);
  if (!year || !month || !day) return text;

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

function fieldValue(
  row: unknown[],
  headers: Map<string, number[]>,
  names: string[],
  occurrence = 0,
) {
  for (const name of names) {
    const indexes = headers.get(normalizeHeader(name));
    if (indexes?.[occurrence] !== undefined) return row[indexes[occurrence]];
  }
  return undefined;
}

function readMemberRows(values: unknown[][]): MemberSheetRecord[] {
  if (values.length < 2) return [];
  const headers = new Map<string, number[]>();
  values[0].forEach((value, index) => {
    const key = normalizeHeader(cellString(value));
    if (key) headers.set(key, [...(headers.get(key) ?? []), index]);
  });
  const hasFirst = headers.has("firstname") || headers.has("givenname");
  const hasLast = headers.has("lastname") || headers.has("surname");
  if (!hasFirst || !hasLast) throw new Error("member_google_headers_missing");

  const records: MemberSheetRecord[] = [];
  for (const [rowOffset, row] of values.slice(1).entries()) {
    const recordType = normalizeHeader(cellString(fieldValue(row, headers, ["Record type"])));
    if (recordType && recordType !== "member") {
      if (recordType === "invite") continue;
      throw new Error("member_google_record_type_invalid");
    }
    const firstName = cellString(fieldValue(row, headers, ["First name", "Given name"]));
    const lastName = cellString(fieldValue(row, headers, ["Last name", "Surname"]));
    const memberId = memberIdValue(fieldValue(row, headers, ["Member ID", "MBC Member ID"]));
    if (!firstName && !lastName) continue;
    const contactNumberHeaders = headers.get("contactnumber") ?? [];
    const rawStatus = cellString(fieldValue(row, headers, ["Status"])).toLowerCase();
    const emergencyPhoneValue =
      fieldValue(row, headers, [
        "Emergency contact number",
        "Emergency phone",
        "Emergency contact phone",
      ]) ?? (contactNumberHeaders.length > 1 ? row[contactNumberHeaders[1]] : undefined);
    const memberSinceValue = cellString(
      fieldValue(row, headers, ["Member since (year)", "Member since year"]),
    );
    const parsed = memberCreateSchema.safeParse({
      firstName,
      lastName,
      email: cellString(fieldValue(row, headers, ["Email", "Email address"])) || null,
      phone: cellString(fieldValue(row, headers, ["Contact number", "Phone", "Mobile"])) || null,
      birthDate: birthdayValue(
        fieldValue(row, headers, ["Birthday", "Birth date", "Date of birth"]),
      ),
      address: cellString(fieldValue(row, headers, ["Address"])) || null,
      emergencyContactName:
        cellString(fieldValue(row, headers, ["Contact name", "Emergency contact name"])) || null,
      emergencyContactRelationship:
        cellString(fieldValue(row, headers, ["Relationship", "Contact relationship"])) || null,
      emergencyContactPhone: cellString(emergencyPhoneValue) || null,
      memberSinceYear: memberSinceValue ? Number(memberSinceValue) : null,
      savedDate: birthdayValue(fieldValue(row, headers, ["Date saved", "Saved date"])),
      baptismDate: birthdayValue(fieldValue(row, headers, ["Date baptized", "Baptism date"])),
      ...(rawStatus ? { status: rawStatus } : {}),
    });
    if (!parsed.success) {
      const fieldLabels: Record<string, string> = {
        firstName: "First name",
        lastName: "Last name",
        email: "Email address",
        phone: "Member contact number",
        birthDate: "Birthday",
        emergencyContactName: "Emergency contact name",
        emergencyContactRelationship: "Emergency contact relationship",
        emergencyContactPhone: "Emergency contact number",
        memberSinceYear: "Member since (year)",
        savedDate: "Date saved",
        baptismDate: "Date baptized",
        status: "Status",
      };
      throw new MemberSheetValidationError(
        parsed.error.issues.map((issue) => {
          const path = issue.path.join(".");
          const label = fieldLabels[path] ?? (path || "Row");
          return {
            field: "",
            message: `Sheet row ${rowOffset + 2}: ${label} ${issue.message.toLowerCase()}`,
          };
        }),
      );
    }
    records.push({
      memberId,
      firstName: parsed.data.firstName,
      lastName: parsed.data.lastName,
      email: parsed.data.email ?? null,
      phone: parsed.data.phone ?? null,
      birthDate: parsed.data.birthDate ?? null,
      address: parsed.data.address ?? null,
      emergencyContactName: parsed.data.emergencyContactName ?? null,
      emergencyContactRelationship: parsed.data.emergencyContactRelationship ?? null,
      emergencyContactPhone: parsed.data.emergencyContactPhone ?? null,
      memberSinceYear: parsed.data.memberSinceYear ?? null,
      savedDate: parsed.data.savedDate ?? null,
      baptismDate: parsed.data.baptismDate ?? null,
      invitedByName:
        cellString(fieldValue(row, headers, ["Invited by", "Inviter", "Invited by member"])) ||
        null,
      invitedByMemberId: null,
      status: rawStatus ? parsed.data.status : null,
    });
  }
  return records;
}

function emailKey(email: string | null) {
  return email?.trim().toLowerCase() ?? "";
}

function birthdayIdentity(firstName: string, lastName: string, birthDate: string | null) {
  return birthDate ? `${firstName}|${lastName}|${birthDate}` : "";
}

function nameIdentity(firstName: string, lastName: string) {
  return `${firstName.trim().toUpperCase()}|${lastName.trim().toUpperCase()}`;
}

function memberIdValue(value: unknown) {
  const text = cellString(value);
  if (!text) return null;
  const memberId = parseMemberId(text);
  if (!memberId) throw new Error("member_google_invalid_member_id");
  return memberId;
}

function inviterIdentity(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export async function POST() {
  const auth = await requireSession(["admin", "leader"], "members");
  if ("response" in auth) return auth.response;
  for (const action of ["create", "update"] as const) {
    if (
      !hasModuleActionAccess(
        auth.user.role,
        auth.user.moduleOverrides,
        auth.user.moduleActionOverrides,
        "members",
        action,
      )
    ) {
      return jsonError("forbidden", 403);
    }
  }

  const spreadsheetIds = (process.env.MEMBERS_GOOGLE_SPREADSHEET_IDS ?? "")
    .split(/[\s,;]+/)
    .map((id) => id.trim())
    .filter(Boolean);
  const range = process.env.MEMBERS_GOOGLE_SHEET_RANGE?.trim() || "Form Responses 1!A:Z";
  if (
    !spreadsheetIds.length ||
    spreadsheetIds.length > MAX_SPREADSHEETS ||
    !process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() ||
    !process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim()
  ) {
    return jsonError("member_google_not_configured", 503);
  }

  try {
    const recordsByIdentity = new Map<string, MemberSheetRecord>();
    for (const spreadsheetId of spreadsheetIds) {
      const values = await readGoogleSheetValues(spreadsheetId, range);
      if (values.length - 1 > MAX_ROWS_PER_SPREADSHEET) {
        return jsonError("member_file_rows", 400);
      }
      for (const record of readMemberRows(values)) {
        const identity = record.memberId
          ? `member-id:${record.memberId}`
          : emailKey(record.email) ||
            birthdayIdentity(record.firstName, record.lastName, record.birthDate);
        const key = identity || nameIdentity(record.firstName, record.lastName);
        const prior = recordsByIdentity.get(key);
        if (
          prior &&
          (prior.memberId !== record.memberId ||
            nameIdentity(prior.firstName, prior.lastName) !==
              nameIdentity(record.firstName, record.lastName))
        ) {
          throw new Error(
            record.memberId
              ? "member_google_member_id_duplicate"
              : "member_google_ambiguous_records",
          );
        }
        if (!identity && prior) {
          throw new Error("member_google_ambiguous_records");
        }
        recordsByIdentity.set(key, record);
      }
    }
    const records = [...recordsByIdentity.values()];
    if (!records.length) return jsonOk({ imported: 0, updated: 0, skipped: 0 });

    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [existing] = await connection.execute<ExistingMemberRow[]>(
        `SELECT id, first_name, last_name, email, phone,
                DATE_FORMAT(birth_date, '%Y-%m-%d') AS birth_date, address,
                emergency_contact_name, emergency_contact_relationship,
                emergency_contact_phone,
                CAST(member_since_date AS UNSIGNED) AS member_since_year,
                DATE_FORMAT(saved_date, '%Y-%m-%d') AS saved_date,
                DATE_FORMAT(baptism_date, '%Y-%m-%d') AS baptism_date,
                invited_by_member_id, status
         FROM members WHERE deleted_at IS NULL`,
      );
      const byEmail = new Map<string, ExistingMemberRow>();
      const byId = new Map<number, ExistingMemberRow>();
      const byBirthday = new Map<string, ExistingMemberRow[]>();
      const byName = new Map<string, ExistingMemberRow[]>();
      const byInviter = new Map<string, ExistingMemberRow[]>();
      for (const member of existing) {
        byId.set(member.id, member);
        if (member.email) byEmail.set(emailKey(member.email), member);
        const fullName = `${member.first_name} ${member.last_name}`;
        for (const identity of [fullName, member.first_name, member.email].filter(
          (value): value is string => !!value,
        )) {
          const key = inviterIdentity(identity);
          byInviter.set(key, [...(byInviter.get(key) ?? []), member]);
        }
        const nameKey = nameIdentity(member.first_name, member.last_name);
        byName.set(nameKey, [...(byName.get(nameKey) ?? []), member]);
        const key = birthdayIdentity(member.first_name, member.last_name, member.birth_date);
        if (key) byBirthday.set(key, [...(byBirthday.get(key) ?? []), member]);
      }

      const additions: MemberSheetRecord[] = [];
      const updates: { id: number; record: MemberSheetRecord }[] = [];
      let skipped = 0;
      for (const record of records) {
        const inviterMatches = record.invitedByName
          ? (byInviter.get(inviterIdentity(record.invitedByName)) ?? [])
          : [];
        record.invitedByMemberId = inviterMatches.length === 1 ? inviterMatches[0].id : null;
        const identity = birthdayIdentity(record.firstName, record.lastName, record.birthDate);
        const memberIdMatch = record.memberId ? byId.get(record.memberId) : undefined;
        if (record.memberId && !memberIdMatch) {
          skipped += 1;
          continue;
        }
        if (
          memberIdMatch &&
          nameIdentity(memberIdMatch.first_name, memberIdMatch.last_name) !==
            nameIdentity(record.firstName, record.lastName)
        ) {
          skipped += 1;
          continue;
        }
        const matched =
          memberIdMatch ??
          (record.email ? byEmail.get(emailKey(record.email)) : undefined) ??
          (identity && byBirthday.get(identity)?.length === 1
            ? byBirthday.get(identity)?.[0]
            : undefined) ??
          (byName.get(nameIdentity(record.firstName, record.lastName))?.length === 1
            ? byName.get(nameIdentity(record.firstName, record.lastName))?.[0]
            : undefined);
        if (!matched) {
          if (
            !record.email &&
            !record.birthDate &&
            (byName.get(nameIdentity(record.firstName, record.lastName))?.length ?? 0) > 1
          ) {
            skipped += 1;
            continue;
          }
          additions.push(record);
          continue;
        }
        const next = {
          firstName: record.firstName,
          lastName: record.lastName,
          email: record.email ?? matched.email,
          phone: record.phone ?? matched.phone,
          birthDate: record.birthDate ?? matched.birth_date,
          address: record.address ?? matched.address,
          emergencyContactName: record.emergencyContactName ?? matched.emergency_contact_name,
          emergencyContactRelationship:
            record.emergencyContactRelationship ?? matched.emergency_contact_relationship,
          emergencyContactPhone: record.emergencyContactPhone ?? matched.emergency_contact_phone,
          memberSinceYear: record.memberSinceYear ?? matched.member_since_year,
          savedDate: record.savedDate ?? matched.saved_date,
          baptismDate: record.baptismDate ?? matched.baptism_date,
          invitedByMemberId: record.invitedByMemberId ?? matched.invited_by_member_id,
          status: record.status ?? matched.status,
        };
        if (
          next.firstName === matched.first_name &&
          next.lastName === matched.last_name &&
          next.email === matched.email &&
          next.phone === matched.phone &&
          next.birthDate === matched.birth_date &&
          next.address === matched.address &&
          next.emergencyContactName === matched.emergency_contact_name &&
          next.emergencyContactRelationship === matched.emergency_contact_relationship &&
          next.emergencyContactPhone === matched.emergency_contact_phone &&
          next.memberSinceYear === matched.member_since_year &&
          next.savedDate === matched.saved_date &&
          next.baptismDate === matched.baptism_date &&
          next.invitedByMemberId === matched.invited_by_member_id &&
          next.status === matched.status
        ) {
          skipped += 1;
        } else {
          updates.push({ id: matched.id, record: { ...record, ...next } });
        }
      }

      for (const update of updates) {
        await connection.execute<ResultSetHeader>(
          `UPDATE members
           SET first_name = ?, last_name = ?, email = ?, phone = ?, birth_date = ?, address = ?,
               emergency_contact_name = ?, emergency_contact_relationship = ?,
               emergency_contact_phone = ?, member_since_date = ?, saved_date = ?,
               baptism_date = ?, invited_by_member_id = ?, status = ?
           WHERE id = ?`,
          [
            update.record.firstName,
            update.record.lastName,
            update.record.email,
            update.record.phone,
            update.record.birthDate,
            update.record.address,
            update.record.emergencyContactName,
            update.record.emergencyContactRelationship,
            update.record.emergencyContactPhone,
            update.record.memberSinceYear,
            update.record.savedDate,
            update.record.baptismDate,
            update.record.invitedByMemberId,
            update.record.status,
            update.id,
          ],
        );
      }
      for (const member of additions) {
        await connection.execute<ResultSetHeader>(
          `INSERT INTO members
            (first_name, last_name, email, phone, status, birth_date, address,
             emergency_contact_name, emergency_contact_relationship, emergency_contact_phone,
             member_since_date, saved_date, baptism_date, invited_by_member_id,
             created_by_user_id, created_by_name)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            member.firstName,
            member.lastName,
            member.email,
            member.phone,
            member.status ?? "active",
            member.birthDate,
            member.address,
            member.emergencyContactName,
            member.emergencyContactRelationship,
            member.emergencyContactPhone,
            member.memberSinceYear,
            member.savedDate,
            member.baptismDate,
            member.invitedByMemberId,
            auth.user.id,
            auth.user.displayName,
          ],
        );
      }
      await connection.commit();
      return jsonOk({ imported: additions.length, updated: updates.length, skipped });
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
    if (error instanceof MemberSheetValidationError) {
      return jsonError("member_google_invalid_rows", 400, error.details);
    }
    if (error instanceof GoogleSheetsError) {
      if (error.status === 404) return jsonError("member_google_sheet_not_found", 502);
      if (error.status === 403) return jsonError("member_google_access_denied", 502);
      if (error.status === 400) return jsonError("member_google_range_invalid", 502);
      return jsonError("member_google_sync_failed", 502);
    }
    if (error instanceof Error && error.message.startsWith("member_google_")) {
      return jsonError(error.message, 400);
    }
    return jsonError("member_google_sync_failed", 502);
  }
}
