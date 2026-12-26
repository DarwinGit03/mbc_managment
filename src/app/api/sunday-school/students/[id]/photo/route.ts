import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import {
  profileImageUploadError,
  readProfileImage,
  removeProfileImage,
  saveProfileImage,
} from "@/lib/server/profile-images";

type RouteContext = { params: Promise<{ id: string }> };
interface ImageRow extends RowDataPacket {
  profile_image_key: string | null;
}

async function parseId(context: RouteContext) {
  const { id } = await context.params;
  if (!/^[1-9]\d*$/.test(id)) return null;
  const numericId = Number(id);
  return Number.isSafeInteger(numericId) ? numericId : null;
}

export async function GET(_request: Request, context: RouteContext) {
  const auth = await requireSession(undefined, "sunday_school");
  if ("response" in auth) return auth.response;
  const id = await parseId(context);
  if (!id) return jsonError("not_found", 404);
  try {
    const [rows] = await db.execute<ImageRow[]>(
      "SELECT profile_image_key FROM sunday_school_students WHERE id = ? AND deleted_at IS NULL LIMIT 1",
      [id],
    );
    const image = rows[0]?.profile_image_key
      ? await readProfileImage(rows[0].profile_image_key)
      : null;
    if (!image) return jsonError("not_found", 404);
    return new Response(new Uint8Array(image.bytes), {
      headers: {
        "Content-Type": image.mimeType,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireSession(["admin", "leader"], "sunday_school", "update");
  if ("response" in auth) return auth.response;
  const id = await parseId(context);
  if (!id) return jsonError("not_found", 404);
  let newKey: string | null = null;
  try {
    const formData = await request.formData();
    const file = formData.get("photo");
    if (!(file instanceof File)) return jsonError("profile_image_required", 400);
    const [rows] = await db.execute<ImageRow[]>(
      "SELECT profile_image_key FROM sunday_school_students WHERE id = ? AND deleted_at IS NULL LIMIT 1",
      [id],
    );
    if (!rows[0]) return jsonError("not_found", 404);
    newKey = await saveProfileImage(file);
    const [result] = await db.execute<ResultSetHeader>(
      "UPDATE sunday_school_students SET profile_image_key = ? WHERE id = ?",
      [newKey, id],
    );
    if (!result.affectedRows) {
      await removeProfileImage(newKey);
      return jsonError("not_found", 404);
    }
    await removeProfileImage(rows[0].profile_image_key).catch(() => undefined);
    return jsonOk({ imageUrl: `/api/sunday-school/students/${id}/photo` });
  } catch (error) {
    if (newKey) await removeProfileImage(newKey).catch(() => undefined);
    const uploadError = profileImageUploadError(error);
    if (uploadError) return jsonError(uploadError, 400);
    return jsonError("internal_error", 500);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSession(["admin", "leader"], "sunday_school", "update");
  if ("response" in auth) return auth.response;
  const id = await parseId(context);
  if (!id) return jsonError("not_found", 404);
  try {
    const [rows] = await db.execute<ImageRow[]>(
      "SELECT profile_image_key FROM sunday_school_students WHERE id = ? AND deleted_at IS NULL LIMIT 1",
      [id],
    );
    if (!rows[0]) return jsonError("not_found", 404);
    await db.execute<ResultSetHeader>(
      "UPDATE sunday_school_students SET profile_image_key = NULL WHERE id = ?",
      [id],
    );
    await removeProfileImage(rows[0].profile_image_key).catch(() => undefined);
    return jsonOk({ imageUrl: null });
  } catch {
    return jsonError("internal_error", 500);
  }
}
