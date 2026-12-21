import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { z } from "zod";
import { db } from "@/lib/db";
import { isIsoDate } from "@/lib/server/attendance";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { uppercaseText } from "@/lib/text-format";
import { removeProfileImage } from "@/lib/server/profile-images";

type RouteContext = { params: Promise<{ id: string }> };

interface StudentRow extends RowDataPacket {
  id: number;
  profile_image_key?: string | null;
}

const studentUpdateSchema = z
  .object({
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
    isActive: z.boolean(),
  })
  .partial()
  .refine((student) => Object.keys(student).length > 0, {
    message: "Provide at least one field to update.",
  });

async function parseId(context: RouteContext): Promise<number | null> {
  const { id } = await context.params;
  if (!/^[1-9]\d*$/.test(id)) return null;
  const numericId = Number(id);
  return Number.isSafeInteger(numericId) ? numericId : null;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSession(["admin", "leader"], "sunday_school", "update");
  if ("response" in auth) return auth.response;

  const id = await parseId(context);
  if (!id) return jsonError("sunday_school_student_not_found", 404);

  const parsed = await parseJson(request, studentUpdateSchema);
  if (!parsed.success) return parsed.response;

  try {
    const [students] = await db.execute<StudentRow[]>(
      "SELECT id FROM sunday_school_students WHERE id = ? LIMIT 1",
      [id],
    );
    if (!students[0]) return jsonError("sunday_school_student_not_found", 404);

    if (parsed.data.centerId !== undefined) {
      const [centers] = await db.execute<StudentRow[]>(
        "SELECT id FROM sunday_school_centers WHERE id = ? AND is_active = 1 LIMIT 1",
        [parsed.data.centerId],
      );
      if (!centers[0]) return jsonError("sunday_school_center_not_found", 400);
    }

    const columns = {
      firstName: "first_name",
      lastName: "last_name",
      birthday: "birthday",
      centerId: "center_id",
      contactPerson: "contact_person",
      contactNumber: "contact_number",
      isActive: "is_active",
    } as const;
    const assignments: string[] = [];
    const values: (string | number | null)[] = [];

    for (const [field, column] of Object.entries(columns)) {
      if (Object.hasOwn(parsed.data, field)) {
        assignments.push(`${column} = ?`);
        const value = parsed.data[field as keyof typeof parsed.data];
        values.push(typeof value === "boolean" ? Number(value) : (value ?? null));
      }
    }

    values.push(id);
    await db.execute<ResultSetHeader>(
      `UPDATE sunday_school_students SET ${assignments.join(", ")} WHERE id = ?`,
      values,
    );
    return jsonOk({ success: true });
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSession(["admin", "leader"], "sunday_school", "delete");
  if ("response" in auth) return auth.response;

  const id = await parseId(context);
  if (!id) return jsonError("sunday_school_student_not_found", 404);

  try {
    const [students] = await db.execute<StudentRow[]>(
      "SELECT id, profile_image_key FROM sunday_school_students WHERE id = ? LIMIT 1",
      [id],
    );
    if (!students[0]) return jsonError("sunday_school_student_not_found", 404);
    const [result] = await db.execute<ResultSetHeader>(
      "DELETE FROM sunday_school_students WHERE id = ?",
      [id],
    );
    if (result.affectedRows) {
      await removeProfileImage(students[0].profile_image_key ?? null).catch(() => undefined);
    }
    return result.affectedRows
      ? new Response(null, { status: 204 })
      : jsonError("sunday_school_student_not_found", 404);
  } catch {
    return jsonError("internal_error", 500);
  }
}
