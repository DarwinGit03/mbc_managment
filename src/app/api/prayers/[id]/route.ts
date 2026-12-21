import type { ResultSetHeader } from "mysql2";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/server/session";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { prayerStatusSchema } from "@/lib/validation/prayer";

type RouteContext = { params: Promise<{ id: string }> };
export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSession(["admin", "leader"], "prayers", "update");
  if ("response" in auth) return auth.response;
  const rawId = (await context.params).id;
  if (!/^[1-9]\d*$/.test(rawId) || !Number.isSafeInteger(Number(rawId)))
    return jsonError("not_found", 404);
  const parsed = await parseJson(request, prayerStatusSchema);
  if (!parsed.success) return parsed.response;
  if (auth.user.role !== "admin") {
    return jsonError("forbidden", 403);
  }
  try {
    const [result] = await db.execute<ResultSetHeader>(
      "UPDATE prayer_requests SET status = ? WHERE id = ?",
      [parsed.data.status, Number(rawId)],
    );
    return result.affectedRows
      ? jsonOk({ status: parsed.data.status })
      : jsonError("not_found", 404);
  } catch {
    return jsonError("internal_error", 500);
  }
}
