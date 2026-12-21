import { createHash, randomBytes } from "node:crypto";
import type { ResultSetHeader } from "mysql2";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/server/session";
import { jsonError, jsonOk } from "@/lib/server/http";

type RouteContext = { params: Promise<{ id: string }> };
export async function POST(_request: Request, context: RouteContext) {
  const auth = await requireSession(["admin", "leader"], "invitations", "update");
  if ("response" in auth) return auth.response;
  const rawId = (await context.params).id;
  if (!/^[1-9]\d*$/.test(rawId) || !Number.isSafeInteger(Number(rawId)))
    return jsonError("not_found", 404);
  const id = Number(rawId);
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  try {
    const [result] = await db.execute<ResultSetHeader>(
      "UPDATE event_invites SET token_hash = ? WHERE id = ?",
      [tokenHash, id],
    );
    if (!result.affectedRows) {
      const [rows] = await db.execute<(import("mysql2").RowDataPacket & { id: number })[]>(
        "SELECT id FROM event_invites WHERE id = ? LIMIT 1",
        [id],
      );
      if (!rows[0]) return jsonError("not_found", 404);
    }
    return jsonOk({ rsvpPath: `/rsvp/${token}` });
  } catch {
    return jsonError("internal_error", 500);
  }
}
