import { db } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireSession(["admin"], "invite_registrations", "delete");
  if ("response" in auth) return auth.response;

  const { id: rawId } = await params;
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id < 1) {
    return jsonError("discipleship_activity_not_found", 404);
  }

  try {
    const [result] = await db.execute("DELETE FROM invite_discipleship_activities WHERE id = ?", [
      id,
    ]);
    if (!("affectedRows" in result) || !result.affectedRows) {
      return jsonError("discipleship_activity_not_found", 404);
    }
    return jsonOk({ deleted: true });
  } catch {
    return jsonError("internal_error", 500);
  }
}
