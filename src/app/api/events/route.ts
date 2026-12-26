import type { ResultSetHeader } from "mysql2";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/server/session";
import { buildEventWhere } from "@/lib/server/event-query";
import {
  eventColumns,
  synchronizeEventStatuses,
  toEvent,
  toSqlDateTime,
  type EventRow,
} from "@/lib/server/events";
import { jsonError, jsonOk, jsonValidationError, parseJson } from "@/lib/server/http";
import { eventCreateSchema, eventListQuerySchema } from "@/lib/validation/event";

export async function GET(request: Request) {
  const auth = await requireSession(undefined, "events");
  if ("response" in auth) return auth.response;
  const memberView = auth.user.role === "member";
  const url = new URL(request.url);
  const parsed = eventListQuerySchema.safeParse({
    q: url.searchParams.get("q") ?? undefined,
    status: url.searchParams.get("status") ?? undefined,
  });
  if (!parsed.success) return jsonValidationError(parsed.error, "invalid_query");
  try {
    await synchronizeEventStatuses();
    const where = buildEventWhere(parsed.data);
    const visibility = memberView ? "status IN ('upcoming', 'ongoing', 'completed')" : "";
    const sqlWhere = ["deleted_at IS NULL", visibility, where.sql.replace(/^WHERE\s*/, "")]
      .filter(Boolean)
      .join(" AND ");
    const [rows] = await db.execute<EventRow[]>(
      `SELECT ${eventColumns} FROM events ${sqlWhere ? `WHERE ${sqlWhere}` : ""} ORDER BY updated_at DESC, created_at DESC, id DESC LIMIT 200`,
      where.values,
    );
    return jsonOk({ events: rows.map(toEvent), truncated: rows.length === 200 });
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function POST(request: Request) {
  const auth = await requireSession(["admin", "leader"], "events", "create");
  if ("response" in auth) return auth.response;
  const parsed = await parseJson(request, eventCreateSchema);
  if (!parsed.success) return parsed.response;
  const event = parsed.data;
  try {
    const [result] = await db.execute<ResultSetHeader>(
      `INSERT INTO events (title, description, starts_at, ends_at, location, registration_url, status, is_public, image_path)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      [
        event.title,
        event.description ?? null,
        toSqlDateTime(event.startsAt),
        event.endsAt ? toSqlDateTime(event.endsAt) : null,
        event.location ?? null,
        event.registrationUrl ?? null,
        event.status,
        event.isPublic ? 1 : 0,
      ],
    );
    await synchronizeEventStatuses();
    const created = await db.execute<EventRow[]>(
      `SELECT ${eventColumns} FROM events WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
      [result.insertId],
    );
    return created[0][0]
      ? jsonOk({ event: toEvent(created[0][0]) }, 201)
      : jsonError("internal_error", 500);
  } catch {
    return jsonError("internal_error", 500);
  }
}
