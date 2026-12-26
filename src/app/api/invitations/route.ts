import { createHash, randomBytes } from "node:crypto";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { synchronizeEventStatuses } from "@/lib/server/events";
import { requireSession } from "@/lib/server/session";
import { jsonError, jsonOk, jsonValidationError, parseJson } from "@/lib/server/http";
import { inviteCreateSchema, inviteListQuerySchema } from "@/lib/validation/invite";

interface InviteRow extends RowDataPacket {
  id: number;
  event_id: number;
  event_title: string;
  guest_name: string;
  guest_email: string | null;
  status: "pending" | "accepted" | "declined" | "attended";
  created_at: Date;
}
const selectInvite = `SELECT i.id, i.event_id, e.title AS event_title, i.guest_name, i.guest_email, i.status, i.created_at
  FROM event_invites i INNER JOIN events e ON e.id = i.event_id AND e.deleted_at IS NULL`;

export async function GET(request: Request) {
  const auth = await requireSession(undefined, "invitations");
  if ("response" in auth) return auth.response;
  const url = new URL(request.url);
  const parsed = inviteListQuerySchema.safeParse({
    q: url.searchParams.get("q") ?? undefined,
    status: url.searchParams.get("status") ?? undefined,
  });
  if (!parsed.success) return jsonValidationError(parsed.error, "invalid_query");
  const conditions: string[] = [];
  const values: string[] = [];
  if (parsed.data.q) {
    conditions.push("(i.guest_name LIKE ? OR i.guest_email LIKE ? OR e.title LIKE ?)");
    const term = `%${parsed.data.q}%`;
    values.push(term, term, term);
  }
  if (parsed.data.status) {
    conditions.push("i.status = ?");
    values.push(parsed.data.status);
  }
  try {
    await synchronizeEventStatuses();
    const [rows] = await db.execute<InviteRow[]>(
      `${selectInvite} ${conditions.length ? `WHERE ${conditions.join(" AND ")}` : ""} ORDER BY i.updated_at DESC, i.created_at DESC, i.id DESC LIMIT 300`,
      values,
    );
    return jsonOk({
      invitations: rows.map((row) => ({
        id: row.id,
        eventId: row.event_id,
        eventTitle: row.event_title,
        guestName: row.guest_name,
        guestEmail: row.guest_email,
        status: row.status,
        createdAt: row.created_at,
      })),
    });
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function POST(request: Request) {
  const auth = await requireSession(["admin", "leader"], "invitations", "create");
  if ("response" in auth) return auth.response;
  const parsed = await parseJson(request, inviteCreateSchema);
  if (!parsed.success) return parsed.response;
  try {
    await synchronizeEventStatuses();
    const [events] = await db.execute<(RowDataPacket & { status: string })[]>(
      "SELECT status FROM events WHERE id = ? AND deleted_at IS NULL LIMIT 1",
      [parsed.data.eventId],
    );
    if (!events[0]) return jsonError("event_not_found", 404);
    if (events[0].status !== "upcoming" && events[0].status !== "ongoing")
      return jsonError("event_not_open_for_invitations", 409);
    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const [result] = await db.execute<ResultSetHeader>(
      "INSERT INTO event_invites (event_id, guest_name, guest_email, token_hash) VALUES (?, ?, ?, ?)",
      [parsed.data.eventId, parsed.data.guestName, parsed.data.guestEmail ?? null, tokenHash],
    );
    const [rows] = await db.execute<InviteRow[]>(`${selectInvite} WHERE i.id = ? LIMIT 1`, [
      result.insertId,
    ]);
    const row = rows[0];
    return row
      ? jsonOk(
          {
            invitation: {
              id: row.id,
              eventId: row.event_id,
              eventTitle: row.event_title,
              guestName: row.guest_name,
              guestEmail: row.guest_email,
              status: row.status,
              createdAt: row.created_at,
              rsvpPath: `/rsvp/${token}`,
            },
          },
          201,
        )
      : jsonError("internal_error", 500);
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ER_DUP_ENTRY"
    )
      return jsonError("guest_already_invited", 409);
    return jsonError("internal_error", 500);
  }
}
