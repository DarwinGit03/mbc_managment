import type { ResultSetHeader, RowDataPacket } from "mysql2";
import * as XLSX from "xlsx";
import { db } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/server/http";
import { isIsoDate } from "@/lib/server/attendance";
import { requireSession } from "@/lib/server/session";
import { uppercaseText } from "@/lib/text-format";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 500;

type EnrollmentRow = {
  row: number;
  firstName: string;
  lastName: string;
  birthday: string | null;
  centerId: number;
  contactPerson: string;
  contactNumber: string;
};

interface CenterRow extends RowDataPacket {
  id: number;
  name: string;
}

interface ExistingStudentRow extends RowDataPacket {
  first_name: string;
  last_name: string;
  birthday: string;
}

function normalizeHeader(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function normalizeText(value: string) {
  return uppercaseText(value).trim().replace(/\s+/g, " ");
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

function birthdayValue(value: unknown) {
  const text = cellString(value);
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const monthFirst = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text);
  if (monthFirst) {
    return `${monthFirst[3]}-${monthFirst[1].padStart(2, "0")}-${monthFirst[2].padStart(2, "0")}`;
  }
  return text;
}

function valueFor(row: Record<string, unknown>, headers: Map<string, string>, ...names: string[]) {
  for (const name of names) {
    const header = headers.get(normalizeHeader(name));
    if (header) return row[header];
  }
  return undefined;
}

export async function POST(request: Request) {
  const auth = await requireSession(["admin", "leader"], "sunday_school", "create");
  if ("response" in auth) return auth.response;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonError("sunday_school_file_unreadable", 400);
  }

  const file = formData.get("file");
  if (!(file instanceof File)) return jsonError("sunday_school_file_required", 400);
  if (!file.size || file.size > MAX_FILE_BYTES) return jsonError("sunday_school_file_size", 400);
  if (!/\.(xlsx|xls|csv)$/i.test(file.name)) return jsonError("sunday_school_file_type", 400);

  let rows: Record<string, unknown>[];
  try {
    const workbook = XLSX.read(Buffer.from(await file.arrayBuffer()), {
      type: "buffer",
      cellDates: true,
    });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet) return jsonError("sunday_school_file_empty", 400);
    rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: true });
  } catch {
    return jsonError("sunday_school_file_unreadable", 400);
  }

  if (!rows.length) return jsonError("sunday_school_file_empty", 400);
  if (rows.length > MAX_ROWS) return jsonError("sunday_school_file_rows", 400);

  const headers = new Map(Object.keys(rows[0]).map((header) => [normalizeHeader(header), header]));
  if (
    (!headers.has("firstname") && !headers.has("givenname")) ||
    (!headers.has("lastname") && !headers.has("surname")) ||
    (!headers.has("center") && !headers.has("centrename"))
  ) {
    return jsonError("sunday_school_name_headers_missing", 400);
  }

  const [centerRows] = await db.execute<CenterRow[]>(
    "SELECT id, name FROM sunday_school_centers WHERE is_active = 1",
  );
  const centerIds = new Map(centerRows.map((center) => [normalizeText(center.name), center.id]));
  const errors: { field: string; message: string }[] = [];
  const enrollments: EnrollmentRow[] = [];
  const seenIdentities = new Set<string>();

  rows.forEach((row, index) => {
    const firstName = normalizeText(cellString(valueFor(row, headers, "First name", "Given name")));
    const lastName = normalizeText(cellString(valueFor(row, headers, "Last name", "Surname")));
    const centerName = normalizeText(cellString(valueFor(row, headers, "Center", "Center name")));
    const birthday = birthdayValue(valueFor(row, headers, "Birthday", "Date of birth"));
    const contactPerson = normalizeText(cellString(valueFor(row, headers, "Contact person")));
    const contactNumber = cellString(valueFor(row, headers, "Contact number", "Phone", "Mobile"));
    const centerId = centerIds.get(centerName);
    const line = index + 2;

    if (!firstName || firstName.length > 100) {
      errors.push({
        field: `Row ${line} · firstName`,
        message: "is required and must be 100 characters or fewer.",
      });
    }
    if (!lastName || lastName.length > 100) {
      errors.push({
        field: `Row ${line} · lastName`,
        message: "is required and must be 100 characters or fewer.",
      });
    }
    if (!centerId) {
      errors.push({
        field: `Row ${line} · center`,
        message: "must match an active Sunday School center.",
      });
    }
    if (birthday && !/^\d{4}-\d{2}-\d{2}$/.test(birthday)) {
      errors.push({ field: `Row ${line} · birthday`, message: "must use YYYY-MM-DD." });
    } else if (birthday && !isIsoDate(birthday)) {
      errors.push({ field: `Row ${line} · birthday`, message: "must be a valid date." });
    }
    if (contactPerson.length > 160) {
      errors.push({
        field: `Row ${line} · contactPerson`,
        message: "must be 160 characters or fewer.",
      });
    }
    if (contactNumber.length > 255) {
      errors.push({
        field: `Row ${line} · contactNumber`,
        message: "must be 255 characters or fewer.",
      });
    }

    if (firstName && lastName && birthday && centerId) {
      const identity = `${firstName}|${lastName}|${birthday}`;
      if (seenIdentities.has(identity)) {
        errors.push({
          field: `Row ${line} · name`,
          message: "this student appears more than once with the same birthday.",
        });
      }
      seenIdentities.add(identity);
    }

    if (firstName && lastName && centerId && (!birthday || isIsoDate(birthday))) {
      enrollments.push({
        row: line,
        firstName,
        lastName,
        birthday,
        centerId,
        contactPerson,
        contactNumber,
      });
    }
  });

  if (errors.length)
    return jsonError("sunday_school_import_invalid_rows", 400, errors.slice(0, 30));

  const identified = enrollments.filter((student) => student.birthday);
  const connection = await db.getConnection();
  try {
    if (identified.length) {
      const tuples = identified.map(() => "(?, ?, ?)").join(", ");
      const values = identified.flatMap((student) => [
        student.firstName,
        student.lastName,
        student.birthday,
      ]);
      const [existing] = await connection.query<ExistingStudentRow[]>(
        `SELECT first_name, last_name, DATE_FORMAT(birthday, '%Y-%m-%d') AS birthday
         FROM sunday_school_students
         WHERE (first_name, last_name, birthday) IN (${tuples})`,
        values,
      );
      if (existing.length) {
        const existingIdentities = new Set(
          existing.map(
            (student) => `${student.first_name}|${student.last_name}|${student.birthday}`,
          ),
        );
        const duplicateRows = identified
          .filter((student) =>
            existingIdentities.has(`${student.firstName}|${student.lastName}|${student.birthday}`),
          )
          .map((student) => ({
            field: `Row ${student.row} · name`,
            message: "a student with this name and birthday is already enrolled.",
          }));
        if (duplicateRows.length) {
          return jsonError("sunday_school_import_duplicates", 409, duplicateRows.slice(0, 30));
        }
      }
    }

    await connection.beginTransaction();
    const valueGroups = enrollments.map(() => "(?, ?, ?, ?, ?, ?, ?)").join(", ");
    const values = enrollments.flatMap((student) => [
      student.firstName,
      student.lastName,
      student.birthday,
      student.centerId,
      student.contactPerson,
      student.contactNumber,
      auth.user.id,
    ]);
    await connection.execute<ResultSetHeader>(
      `INSERT INTO sunday_school_students
        (first_name, last_name, birthday, center_id, contact_person, contact_number, created_by_user_id)
       VALUES ${valueGroups}`,
      values,
    );
    await connection.commit();
    return jsonOk({ imported: enrollments.length });
  } catch {
    await connection.rollback().catch(() => undefined);
    return jsonError("internal_error", 500);
  } finally {
    connection.release();
  }
}
