import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { INVITE_STATUS_TRANSITIONS } from "@/lib/domain";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/server/session";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { inviteUpdateSchema } from "@/lib/validation/invite";

type RouteContext = { params: Promise<{ id: string }> };
interface InviteStatusRow extends RowDataPacket {
  status: "pending" | "accepted" | "declined" | "attended";
}
function parseId(raw: string) {
  if (!/^[1-9]\d*$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : null;
}
const selectInvite = `SELECT i.id, i.event_id, e.title AS event_title, i.guest_name, i.guest_email, i.status, i.created_at FROM event_invites i INNER JOIN events e ON e.id = i.event_id AND e.deleted_at IS NULL`;

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSession(["admin", "leader"], "invitations", "update");
  if ("response" in auth) return auth.response;
  const id = parseId((await context.params).id);
  if (!id) return jsonError("not_found", 404);
  const parsed = await parseJson(request, inviteUpdateSchema);
  if (!parsed.success) return parsed.response;
  try {
    const [currentRows] = await db.execute<InviteStatusRow[]>(
      "SELECT status FROM event_invites WHERE id = ? LIMIT 1",
      [id],
    );
    const current = currentRows[0];
    if (!current) return jsonError("not_found", 404);
    const next = parsed.data.status;
    if (
      next &&
      next !== current.status &&
      !INVITE_STATUS_TRANSITIONS[current.status].includes(next)
    )
      return jsonError("invalid_status_transition", 409);
    const columns = {
      guestName: "guest_name",
      guestEmail: "guest_email",
      status: "status",
    } as const;
    const assignments: string[] = [];
    const values: (string | null)[] = [];
    for (const [field, column] of Object.entries(columns)) {
      if (Object.hasOwn(parsed.data, field)) {
        assignments.push(`${column} = ?`);
        values.push(parsed.data[field as keyof typeof parsed.data] ?? null);
      }
    }
    values.push(String(id));
    const [result] = await db.execute<ResultSetHeader>(
      `UPDATE event_invites SET ${assignments.join(", ")} WHERE id = ?`,
      values,
    );
    void result;
    const [rows] = await db.execute<RowDataPacket[]>(`${selectInvite} WHERE i.id = ? LIMIT 1`, [
      id,
    ]);
    const row = rows[0];
    return row
      ? jsonOk({
          invitation: {
            id: row.id,
            eventId: row.event_id,
            eventTitle: row.event_title,
            guestName: row.guest_name,
            guestEmail: row.guest_email,
            status: row.status,
            createdAt: row.created_at,
          },
        })
      : jsonError("not_found", 404);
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

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSession(["admin"], "invitations", "delete");
  if ("response" in auth) return auth.response;
  const id = parseId((await context.params).id);
  if (!id) return jsonError("not_found", 404);
  try {
    const [result] = await db.execute<ResultSetHeader>("DELETE FROM event_invites WHERE id = ?", [
      id,
    ]);
    return result.affectedRows ? new Response(null, { status: 204 }) : jsonError("not_found", 404);
  } catch {
    return jsonError("internal_error", 500);
  }
}
