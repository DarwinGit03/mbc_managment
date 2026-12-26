import type { ResultSetHeader } from "mysql2";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/server/session";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { prayerCommentRemovalSchema } from "@/lib/validation/prayer";

export async function PATCH(request: Request) {
  const auth = await requireSession(["admin", "leader"], "prayers", "delete");
  if ("response" in auth) return auth.response;

  const parsed = await parseJson(request, prayerCommentRemovalSchema);
  if (!parsed.success) return parsed.response;

  try {
    const [result] = await db.execute<ResultSetHeader>(
      `DELETE c
       FROM prayer_request_comments c
       INNER JOIN prayer_requests p ON p.id = c.prayer_request_id AND p.deleted_at IS NULL
       WHERE c.id = ? AND p.visibility = 'public'`,
      [parsed.data.id],
    );
    return result.affectedRows
      ? jsonOk({ removed: true })
      : jsonError("prayer_comment_not_found", 404);
  } catch {
    return jsonError("internal_error", 500);
  }
}
