import type { ResultSetHeader } from "mysql2";
import { db } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireSession(["admin"], "attendance", "delete");
  if ("response" in auth) return auth.response;

  const { id: rawId } = await params;
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id < 1) return jsonError("shepherding_type_not_found", 404);

  try {
    const [result] = await db.execute<ResultSetHeader>(
      "DELETE FROM member_shepherding_types WHERE id = ?",
      [id],
    );
    if (!result.affectedRows) return jsonError("shepherding_type_not_found", 404);
    return jsonOk({ deleted: true });
  } catch {
    return jsonError("internal_error", 500);
  }
}
