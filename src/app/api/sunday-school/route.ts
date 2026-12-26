import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { z } from "zod";
import { db } from "@/lib/db";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { isIsoDate } from "@/lib/server/attendance";
import { uppercaseText } from "@/lib/text-format";

interface CenterRow extends RowDataPacket {
  id: number;
  name: string;
}

interface StudentRow extends RowDataPacket {
  id: number;
  first_name: string;
  last_name: string;
  birthday: string | null;
  center_id: number;
  center_name: string;
  contact_person: string;
  contact_number: string;
  profile_image_key: string | null;
  is_active: number;
}

const enrollmentSchema = z.object({
  firstName: z.string().trim().min(1).max(100).transform(uppercaseText),
  lastName: z.string().trim().min(1).max(100).transform(uppercaseText),
  birthday: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine(isIsoDate, "Enter a valid birthday.")
    .nullable(),
  centerId: z.number().int().positive(),
  contactPerson: z.string().trim().max(160).transform(uppercaseText),
  contactNumber: z.string().trim().max(255),
});

export async function GET() {
  const auth = await requireSession(undefined, "sunday_school");
  if ("response" in auth) return auth.response;

  try {
    const [[centers], [students]] = await Promise.all([
      db.execute<CenterRow[]>(
        "SELECT id, name FROM sunday_school_centers WHERE is_active = 1 ORDER BY name",
      ),
      db.execute<StudentRow[]>(
        `SELECT student.id, student.first_name, student.last_name,
          DATE_FORMAT(student.birthday, '%Y-%m-%d') AS birthday,
          student.center_id, center.name AS center_name,
          student.contact_person, student.contact_number, student.profile_image_key, student.is_active
        FROM sunday_school_students student
        INNER JOIN sunday_school_centers center ON center.id = student.center_id
        WHERE student.deleted_at IS NULL
        ORDER BY student.is_active DESC, student.updated_at DESC, student.created_at DESC, student.id DESC`,
      ),
    ]);

    return jsonOk({
      centers,
      students: students.map((student) => ({
        id: student.id,
        firstName: student.first_name,
        lastName: student.last_name,
        birthday: student.birthday,
        centerId: student.center_id,
        centerName: student.center_name,
        contactPerson: student.contact_person,
        contactNumber: student.contact_number,
        profileImageUrl: student.profile_image_key
          ? `/api/sunday-school/students/${student.id}/photo`
          : null,
        isActive: Boolean(student.is_active),
      })),
    });
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function POST(request: Request) {
  const auth = await requireSession(["admin", "leader"], "sunday_school", "create");
  if ("response" in auth) return auth.response;
  const parsed = await parseJson(request, enrollmentSchema);
  if (!parsed.success) return parsed.response;

  try {
    const [centers] = await db.execute<CenterRow[]>(
      "SELECT id, name FROM sunday_school_centers WHERE id = ? AND is_active = 1 LIMIT 1",
      [parsed.data.centerId],
    );
    if (!centers[0]) return jsonError("sunday_school_center_not_found", 400);

    const [result] = await db.execute<ResultSetHeader>(
      `INSERT INTO sunday_school_students
        (first_name, last_name, birthday, center_id, contact_person, contact_number, created_by_user_id)
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        parsed.data.firstName,
        parsed.data.lastName,
        parsed.data.birthday,
        parsed.data.centerId,
        parsed.data.contactPerson,
        parsed.data.contactNumber,
        auth.user.id,
      ],
    );

    return jsonOk({ id: result.insertId }, 201);
  } catch {
    return jsonError("internal_error", 500);
  }
}
