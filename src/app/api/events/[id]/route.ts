import type { ResultSetHeader } from "mysql2";
import { EVENT_STATUS_TRANSITIONS } from "@/lib/domain";
import { db } from "@/lib/db";
import { findEvent, synchronizeEventStatuses, toSqlDateTime } from "@/lib/server/events";
import { requireSession } from "@/lib/server/session";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { eventUpdateSchema } from "@/lib/validation/event";
import { removeEventImage } from "@/lib/server/event-images";

type RouteContext = { params: Promise<{ id: string }> };
async function parseId(context: RouteContext) {
  const { id } = await context.params;
  if (!/^[1-9]\d*$/.test(id)) return null;
  const value = Number(id);
  return Number.isSafeInteger(value) ? value : null;
}

export async function GET(_request: Request, context: RouteContext) {
  const auth = await requireSession(undefined, "events");
  if ("response" in auth) return auth.response;
  const id = await parseId(context);
  if (!id) return jsonError("not_found", 404);
  try {
    await synchronizeEventStatuses();
    const event = await findEvent(id);
    return event ? jsonOk({ event }) : jsonError("not_found", 404);
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSession(["admin", "leader"], "events", "update");
  if ("response" in auth) return auth.response;
  const id = await parseId(context);
  if (!id) return jsonError("not_found", 404);
  const parsed = await parseJson(request, eventUpdateSchema);
  if (!parsed.success) return parsed.response;
  try {
    await synchronizeEventStatuses();
    const existing = await findEvent(id);
    if (!existing) return jsonError("not_found", 404);
    const changes = parsed.data;
    if (
      changes.status &&
      changes.status !== existing.status &&
      !EVENT_STATUS_TRANSITIONS[existing.status].includes(changes.status)
    ) {
      return jsonError("invalid_status_transition", 409);
    }
    const start = changes.startsAt ? new Date(changes.startsAt) : existing.startsAt;
    const end = Object.hasOwn(changes, "endsAt") ? changes.endsAt : existing.endsAt?.toISOString();
    if (end && new Date(end) <= start) return jsonError("invalid_time_range", 400);

    const columns = {
      title: "title",
      description: "description",
      startsAt: "starts_at",
      endsAt: "ends_at",
      location: "location",
      registrationUrl: "registration_url",
      status: "status",
      isPublic: "is_public",
    } as const;
    const sets: string[] = [];
    const values: (string | number | null)[] = [];
    for (const [field, column] of Object.entries(columns)) {
      if (Object.hasOwn(changes, field)) {
        const value = changes[field as keyof typeof changes];
        sets.push(`${column} = ?`);
        values.push(
          field === "startsAt" || field === "endsAt"
            ? value
              ? toSqlDateTime(value as string)
              : null
            : field === "isPublic"
              ? value
                ? 1
                : 0
              : ((value ?? null) as string | number | null),
        );
      }
    }
    values.push(id);
    const [result] = await db.execute<ResultSetHeader>(
      `UPDATE events SET ${sets.join(", ")} WHERE id = ?`,
      values,
    );
    void result;
    await synchronizeEventStatuses();
    const updated = await findEvent(id);
    return updated ? jsonOk({ event: updated }) : jsonError("not_found", 404);
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSession(["admin"], "events", "delete");
  if ("response" in auth) return auth.response;
  const id = await parseId(context);
  if (!id) return jsonError("not_found", 404);
  try {
    const existing = await findEvent(id);
    if (!existing) return jsonError("not_found", 404);
    const [result] = await db.execute<ResultSetHeader>("DELETE FROM events WHERE id = ?", [id]);
    if (result.affectedRows) await removeEventImage(existing.imageUrl).catch(() => undefined);
    return result.affectedRows ? new Response(null, { status: 204 }) : jsonError("not_found", 404);
  } catch {
    return jsonError("internal_error", 500);
  }
}
