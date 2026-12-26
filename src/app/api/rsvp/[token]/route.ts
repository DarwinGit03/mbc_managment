import { createHash } from "node:crypto";
import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { INVITE_STATUS_TRANSITIONS, type InviteStatus } from "@/lib/domain";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { guestRsvpSchema } from "@/lib/validation/invite";
import { enforceRateLimit } from "@/lib/server/rate-limit";

type RouteContext = { params: Promise<{ token: string }> };
interface PublicInviteRow extends RowDataPacket {
  id: number;
  guest_name: string;
  status: InviteStatus;
  event_title: string;
  event_description: string | null;
  starts_at: string;
  ends_at: string | null;
  location: string | null;
  event_status: string;
}
function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
function validToken(token: string) {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

async function findInvite(token: string) {
  const [rows] = await db.execute<PublicInviteRow[]>(
    `SELECT i.id, i.guest_name, i.status,
      e.title AS event_title, e.description AS event_description,
      DATE_FORMAT(e.starts_at, '%Y-%m-%dT%H:%i:%s.000Z') AS starts_at,
      IF(e.ends_at IS NULL, NULL, DATE_FORMAT(e.ends_at, '%Y-%m-%dT%H:%i:%s.000Z')) AS ends_at,
      e.location, e.status AS event_status
     FROM event_invites i INNER JOIN events e ON e.id = i.event_id AND e.deleted_at IS NULL
     WHERE i.token_hash = ? LIMIT 1`,
    [tokenHash(token)],
  );
  return rows[0] ?? null;
}

function publicView(invite: PublicInviteRow) {
  return {
    guestName: invite.guest_name,
    status: invite.status,
    event: {
      title: invite.event_title,
      description: invite.event_description,
      startsAt: invite.starts_at,
      endsAt: invite.ends_at,
      location: invite.location,
    },
    rsvpOpen: invite.event_status === "upcoming" || invite.event_status === "ongoing",
  };
}

export async function GET(_request: Request, context: RouteContext) {
  const { token } = await context.params;
  if (!validToken(token)) return jsonError("invitation_not_found", 404);
  try {
    const invite = await findInvite(token);
    return invite
      ? jsonOk({ invitation: publicView(invite) })
      : jsonError("invitation_not_found", 404);
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function POST(request: Request, context: RouteContext) {
  const { token } = await context.params;
  if (!validToken(token)) return jsonError("invitation_not_found", 404);
  const rateLimit = await enforceRateLimit({
    scope: "public-rsvp",
    identifier: token,
    limit: 20,
    windowMs: 15 * 60 * 1000,
  });
  if (rateLimit) return rateLimit;
  const parsed = await parseJson(request, guestRsvpSchema);
  if (!parsed.success) return parsed.response;
  try {
    const invite = await findInvite(token);
    if (!invite) return jsonError("invitation_not_found", 404);
    if (invite.event_status !== "upcoming" && invite.event_status !== "ongoing")
      return jsonError("rsvp_closed", 409);
    if (
      invite.status !== parsed.data.status &&
      !INVITE_STATUS_TRANSITIONS[invite.status].includes(parsed.data.status)
    )
      return jsonError("rsvp_already_final", 409);
    await db.execute("UPDATE event_invites SET status = ? WHERE id = ?", [
      parsed.data.status,
      invite.id,
    ]);
    const updated = await findInvite(token);
    return updated
      ? jsonOk({ invitation: publicView(updated) })
      : jsonError("invitation_not_found", 404);
  } catch {
    return jsonError("internal_error", 500);
  }
}
