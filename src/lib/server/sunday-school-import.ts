import type { ResultSetHeader, RowDataPacket } from "mysql2";
import * as XLSX from "xlsx";
import { db } from "@/lib/db";
import { isIsoDate } from "@/lib/server/attendance";
import { uppercaseText } from "@/lib/text-format";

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
  id: number;
  first_name: string;
  last_name: string;
  center_id: number;
  birthday: string | null;
  contact_person: string;
  contact_number: string;
}

type ImportOutcome =
  | { ok: true; imported: number; updated: number; skipped: number }
  | {
      ok: false;
      error: string;
      status: number;
      details?: { field: string; message: string }[];
    };

function normalizeHeader(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function normalizeText(value: string) {
  return uppercaseText(value).trim().replace(/\s+/g, " ");
}

function identityKey(firstName: string, lastName: string, centerId: number) {
  return `${normalizeText(firstName)}|${normalizeText(lastName)}|${centerId}`;
}

function cellString(value: unknown) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  return typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
}

function birthdayValue(value: unknown) {
  if (typeof value === "number" && value > 0) {
    const date = XLSX.SSF.parse_date_code(value);
    if (date) {
      return `${date.y.toString().padStart(4, "0")}-${date.m.toString().padStart(2, "0")}-${date.d.toString().padStart(2, "0")}`;
    }
  }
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

export async function importSundaySchoolSpreadsheet(
  buffer: Buffer,
  userId: number,
  duplicateMode: "reject" | "skip" | "upsert",
): Promise<ImportOutcome> {
  let rows: Record<string, unknown>[];
  try {
    const workbook = XLSX.read(buffer, { type: "buffer", cellDates: true });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet) return { ok: false, error: "sunday_school_file_empty", status: 400 };
    rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: true });
  } catch {
    return { ok: false, error: "sunday_school_file_unreadable", status: 400 };
  }

  if (!rows.length) return { ok: false, error: "sunday_school_file_empty", status: 400 };
  if (rows.length > MAX_ROWS) return { ok: false, error: "sunday_school_file_rows", status: 400 };

  const headers = new Map(Object.keys(rows[0]).map((header) => [normalizeHeader(header), header]));
  if (
    (!headers.has("firstname") && !headers.has("givenname")) ||
    (!headers.has("lastname") && !headers.has("surname")) ||
    (!headers.has("center") && !headers.has("centrename"))
  ) {
    return { ok: false, error: "sunday_school_name_headers_missing", status: 400 };
  }

  const [centerRows] = await db.execute<CenterRow[]>(
    "SELECT id, name FROM sunday_school_centers WHERE is_active = 1",
  );
  const centerIds = new Map(centerRows.map((center) => [normalizeText(center.name), center.id]));
  const errors: { field: string; message: string }[] = [];
  const enrollments: EnrollmentRow[] = [];
  const seenIdentities = new Set<string>();
  let skipped = 0;

  rows.forEach((row, index) => {
    const firstName = normalizeText(cellString(valueFor(row, headers, "First name", "Given name")));
    const lastName = normalizeText(cellString(valueFor(row, headers, "Last name", "Surname")));
    const centerName = normalizeText(cellString(valueFor(row, headers, "Center", "Center name")));
    const birthday = birthdayValue(valueFor(row, headers, "Birthday", "Date of birth"));
    const contactPerson = normalizeText(
      cellString(valueFor(row, headers, "Contact person", "Guardian")),
    );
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
    if (contactNumber.length > 40) {
      errors.push({
        field: `Row ${line} · contactNumber`,
        message: "must be 40 characters or fewer.",
      });
    }

    if (firstName && lastName && centerId) {
      const key = identityKey(firstName, lastName, centerId);
      if (seenIdentities.has(key)) {
        if (duplicateMode !== "reject") skipped += 1;
        else {
          errors.push({
            field: `Row ${line} · name`,
            message: "this name and center appear more than once in the spreadsheet.",
          });
        }
        return;
      }
      seenIdentities.add(key);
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

  if (errors.length) {
    return {
      ok: false,
      error: "sunday_school_import_invalid_rows",
      status: 400,
      details: errors.slice(0, 30),
    };
  }

  const connection = await db.getConnection();
  try {
    const [existing] = await connection.execute<ExistingStudentRow[]>(
      `SELECT id, first_name, last_name, center_id, birthday, contact_person, contact_number
       FROM sunday_school_students WHERE deleted_at IS NULL`,
    );
    const existingIdentities = new Map(
      existing.map((student) => [
        identityKey(student.first_name, student.last_name, student.center_id),
        student,
      ]),
    );
    const newEnrollments: EnrollmentRow[] = [];
    const changedStudents: {
      id: number;
      birthday: string | null;
      contactPerson: string;
      contactNumber: string;
    }[] = [];
    const duplicateRows: { field: string; message: string }[] = [];

    for (const student of enrollments) {
      const key = identityKey(student.firstName, student.lastName, student.centerId);
      const existingStudent = existingIdentities.get(key);
      if (existingStudent) {
        if (duplicateMode === "upsert") {
          const birthday = student.birthday ?? existingStudent.birthday;
          const contactPerson = student.contactPerson || existingStudent.contact_person;
          const contactNumber = student.contactNumber || existingStudent.contact_number;
          if (
            birthday !== existingStudent.birthday ||
            contactPerson !== existingStudent.contact_person ||
            contactNumber !== existingStudent.contact_number
          ) {
            changedStudents.push({
              id: existingStudent.id,
              birthday,
              contactPerson,
              contactNumber,
            });
          } else {
            skipped += 1;
          }
        } else if (duplicateMode === "skip") skipped += 1;
        else {
          duplicateRows.push({
            field: `Row ${student.row} · name`,
            message: "a student with this name is already enrolled at this center.",
          });
        }
      } else {
        newEnrollments.push(student);
        existingIdentities.set(key, {
          id: 0,
          first_name: student.firstName,
          last_name: student.lastName,
          center_id: student.centerId,
          birthday: student.birthday,
          contact_person: student.contactPerson,
          contact_number: student.contactNumber,
        } as ExistingStudentRow);
      }
    }

    if (duplicateRows.length) {
      return {
        ok: false,
        error: "sunday_school_import_duplicates",
        status: 409,
        details: duplicateRows.slice(0, 30),
      };
    }

    if (!newEnrollments.length && !changedStudents.length) {
      return { ok: true, imported: 0, updated: 0, skipped };
    }

    await connection.beginTransaction();
    for (const changed of changedStudents) {
      await connection.execute<ResultSetHeader>(
        `UPDATE sunday_school_students
         SET birthday = ?, contact_person = ?, contact_number = ?
         WHERE id = ?`,
        [changed.birthday, changed.contactPerson, changed.contactNumber, changed.id],
      );
    }
    if (newEnrollments.length) {
      const valueGroups = newEnrollments.map(() => "(?, ?, ?, ?, ?, ?, ?)").join(", ");
      const values = newEnrollments.flatMap((student) => [
        student.firstName,
        student.lastName,
        student.birthday,
        student.centerId,
        student.contactPerson,
        student.contactNumber,
        userId,
      ]);
      await connection.execute<ResultSetHeader>(
        `INSERT INTO sunday_school_students
        (first_name, last_name, birthday, center_id, contact_person, contact_number, created_by_user_id)
       VALUES ${valueGroups}`,
        values,
      );
    }
    await connection.commit();
    return { ok: true, imported: newEnrollments.length, updated: changedStudents.length, skipped };
  } catch {
    await connection.rollback().catch(() => undefined);
    return { ok: false, error: "internal_error", status: 500 };
  } finally {
    connection.release();
  }
}
