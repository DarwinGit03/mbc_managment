import type { ResultSetHeader } from "mysql2";
import { db } from "@/lib/db";
import { eventImageUploadError, removeEventImage, saveEventImage } from "@/lib/server/event-images";
import { findEvent } from "@/lib/server/events";
import { jsonError, jsonOk } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";

type RouteContext = { params: Promise<{ id: string }> };

async function parseId(context: RouteContext): Promise<number | null> {
  const { id } = await context.params;
  if (!/^[1-9]\d*$/.test(id)) return null;
  const value = Number(id);
  return Number.isSafeInteger(value) ? value : null;
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireSession(["admin", "leader"], "events", "update");
  if ("response" in auth) return auth.response;
  const id = await parseId(context);
  if (!id) return jsonError("not_found", 404);

  const event = await findEvent(id).catch(() => null);
  if (!event) return jsonError("not_found", 404);

  try {
    const formData = await request.formData();
    const image = formData.get("image");
    if (!(image instanceof File)) return jsonError("image_required", 400);

    const imagePath = await saveEventImage(image);
    try {
      await db.execute<ResultSetHeader>("UPDATE events SET image_path = ? WHERE id = ?", [
        imagePath,
        id,
      ]);
    } catch (error) {
      await removeEventImage(imagePath).catch(() => undefined);
      throw error;
    }
    await removeEventImage(event.imageUrl).catch(() => undefined);
    return jsonOk({ imageUrl: imagePath });
  } catch (error) {
    const uploadError = eventImageUploadError(error);
    if (uploadError === "event_image_size") return jsonError("image_too_large", 413);
    if (uploadError === "event_image_type") return jsonError("unsupported_image_type", 415);
    return jsonError("internal_error", 500);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSession(["admin", "leader"], "events", "update");
  if ("response" in auth) return auth.response;
  const id = await parseId(context);
  if (!id) return jsonError("not_found", 404);

  try {
    const event = await findEvent(id);
    if (!event) return jsonError("not_found", 404);
    await db.execute<ResultSetHeader>("UPDATE events SET image_path = NULL WHERE id = ?", [id]);
    await removeEventImage(event.imageUrl).catch(() => undefined);
    return jsonOk({ imageUrl: null });
  } catch {
    return jsonError("internal_error", 500);
  }
}
