import { db } from "@/lib/db";
import type { RowDataPacket } from "mysql2";
import { jsonError, jsonOk } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { memberCreateSchema } from "@/lib/validation/member";
import * as XLSX from "xlsx";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 500;

type ImportMember = {
  row: number;
  firstName: string;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  birthDate?: string | null;
  address?: string | null;
  status?: "active" | "inactive" | "abroad" | "other";
};

function normalizeHeader(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function cellString(value: unknown) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "number" && value > 0) {
    const date = XLSX.SSF.parse_date_code(value);
    if (date) {
      return `${date.y.toString().padStart(4, "0")}-${date.m.toString().padStart(2, "0")}-${date.d.toString().padStart(2, "0")}`;
    }
  }
  return typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
}

function dateValue(value: unknown) {
  const text = cellString(value);
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const monthFirst = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text);
  if (monthFirst) {
    return `${monthFirst[3]}-${monthFirst[1].padStart(2, "0")}-${monthFirst[2].padStart(2, "0")}`;
  }
  return text;
}

function fieldValue(
  row: Record<string, unknown>,
  headers: Map<string, string>,
  ...names: string[]
) {
  for (const name of names) {
    const header = headers.get(normalizeHeader(name));
    if (header) return row[header];
  }
  return undefined;
}

export async function POST(request: Request) {
  const auth = await requireSession(["admin", "leader"], "members", "create");
  if ("response" in auth) return auth.response;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonError("member_file_unreadable", 400);
  }
  const file = formData.get("file");
  if (!(file instanceof File)) return jsonError("member_file_required", 400);
  if (!file.size || file.size > MAX_FILE_BYTES) return jsonError("member_file_size", 400);
  if (!/\.(xlsx|xls|csv)$/i.test(file.name)) return jsonError("member_file_type", 400);

  let rows: Record<string, unknown>[];
  try {
    const workbook = XLSX.read(Buffer.from(await file.arrayBuffer()), {
      type: "buffer",
      cellDates: true,
    });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet) return jsonError("member_file_empty", 400);
    rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: true });
  } catch {
    return jsonError("member_file_unreadable", 400);
  }
  if (!rows.length) return jsonError("member_file_empty", 400);
  if (rows.length > MAX_ROWS) return jsonError("member_file_rows", 400);

  const headers = new Map(Object.keys(rows[0]).map((header) => [normalizeHeader(header), header]));
  const hasFirstName = headers.has("firstname") || headers.has("givenname");
  const hasLastName = headers.has("lastname") || headers.has("surname"),
    hasFullName = headers.has("name") || headers.has("fullname");
  if ((!hasFirstName || !hasLastName) && !hasFullName)
    return jsonError("member_name_headers_missing", 400);

  const errors: { field: string; message: string }[] = [];
  const members: ImportMember[] = [];
  const seenEmails = new Set<string>();
  const seenIdentity = new Set<string>();
  rows.forEach((row, index) => {
    let firstName = cellString(fieldValue(row, headers, "First name", "Given name"));
    let lastName = cellString(fieldValue(row, headers, "Last name", "Surname"));
    const fullName = cellString(fieldValue(row, headers, "Full name", "Name"));
    if ((!firstName || !lastName) && fullName) {
      const parts = fullName.split(/\s+/);
      lastName = parts.length > 1 ? (parts.pop() ?? "") : "";
      firstName = parts.join(" ");
    }
    const raw = {
      firstName,
      lastName,
      email: cellString(fieldValue(row, headers, "Email", "Email address")) || null,
      phone: cellString(fieldValue(row, headers, "Contact number", "Phone", "Mobile")) || null,
      birthDate: dateValue(fieldValue(row, headers, "Birthday", "Birth date", "Date of birth")),
      address: cellString(fieldValue(row, headers, "Address")) || null,
      status: cellString(fieldValue(row, headers, "Status")).toLowerCase() || "active",
    };
    const parsed = memberCreateSchema.safeParse(raw);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        errors.push({
          field: `Row ${index + 2} · ${issue.path.join(" ") || "record"}`,
          message: issue.message,
        });
      }
      return;
    }

    const email = parsed.data.email?.toLowerCase();
    if (email && seenEmails.has(email)) {
      errors.push({
        field: `Row ${index + 2} · email`,
        message: "This email appears more than once in the file.",
      });
      return;
    }
    if (email) seenEmails.add(email);
    if (parsed.data.birthDate) {
      const identity = `${parsed.data.firstName}|${parsed.data.lastName}|${parsed.data.birthDate}`;
      if (seenIdentity.has(identity)) {
        errors.push({
          field: `Row ${index + 2} · name`,
          message: "This person appears more than once with the same birthday.",
        });
        return;
      }
      seenIdentity.add(identity);
    }
    members.push({ row: index + 2, ...parsed.data });
  });

  if (errors.length) return jsonError("member_import_invalid_rows", 400, errors.slice(0, 30));

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const duplicates: { field: string; message: string }[] = [];
    const emails = [...new Set(members.flatMap((member) => (member.email ? [member.email] : [])))];
    const knownEmails = new Set<string>();
    if (emails.length) {
      const [found] = await connection.query<(RowDataPacket & { email: string })[]>(
        `SELECT email FROM members WHERE email IN (${emails.map(() => "?").join(", ")})`,
        emails,
      );
      for (const row of found) knownEmails.add(row.email.toLowerCase());
    }
    const identities = members.filter((member) => member.birthDate);
    const knownIdentities = new Set<string>();
    if (identities.length) {
      const identitySql = identities.map(() => "(?, ?, ?)").join(", ");
      const identityValues = identities.flatMap((member) => [
        member.firstName,
        member.lastName,
        member.birthDate,
      ]);
      const [found] = await connection.query<
        (RowDataPacket & {
          first_name: string;
          last_name: string;
          birth_date: string;
        })[]
      >(
        `SELECT first_name, last_name, DATE_FORMAT(birth_date, '%Y-%m-%d') AS birth_date
         FROM members
         WHERE (first_name, last_name, birth_date) IN (${identitySql})`,
        identityValues,
      );
      for (const row of found) {
        knownIdentities.add(`${row.first_name}|${row.last_name}|${row.birth_date}`);
      }
    }
    for (const member of members) {
      if (member.email && knownEmails.has(member.email.toLowerCase())) {
        duplicates.push({
          field: `Row ${member.row} · email`,
          message: "This email is already registered as a member.",
        });
      }
      if (
        member.birthDate &&
        knownIdentities.has(`${member.firstName}|${member.lastName}|${member.birthDate}`)
      ) {
        duplicates.push({
          field: `Row ${member.row} · name`,
          message: "A member with this name and birthday already exists.",
        });
      }
    }
    if (duplicates.length) {
      await connection.rollback();
      return jsonError("member_import_duplicates", 409, duplicates.slice(0, 30));
    }

    const insertValues = members.flatMap((member) => [
      member.firstName,
      member.lastName,
      member.email ?? null,
      member.phone ?? null,
      member.status ?? "active",
      member.birthDate ?? null,
      member.address ?? null,
      auth.user.id,
      auth.user.displayName,
    ]);
    const valueGroups = members.map(() => "(?, ?, ?, ?, ?, ?, ?, ?, ?)").join(", ");
    await connection.execute(
      `INSERT INTO members (
        first_name, last_name, email, phone, status, birth_date, address,
        created_by_user_id, created_by_name
      ) VALUES ${valueGroups}`,
      insertValues,
    );
    await connection.commit();
    return jsonOk({ imported: members.length });
  } catch {
    await connection.rollback().catch(() => undefined);
    return jsonError("internal_error", 500);
  } finally {
    connection.release();
  }
}
