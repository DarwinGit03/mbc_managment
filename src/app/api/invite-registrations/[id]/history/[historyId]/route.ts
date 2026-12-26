import type { ResultSetHeader } from "mysql2";
import { db } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; historyId: string }> },
) {
  const auth = await requireSession(["admin", "leader"], "invite_registrations", "delete");
  if ("response" in auth) return auth.response;

  const { id, historyId } = await params;
  if (!/^\d+$/.test(id) || !/^\d+$/.test(historyId)) {
    return jsonError("invite_registration_not_found", 404);
  }

  try {
    const [result] = await db.execute<ResultSetHeader>(
      `UPDATE invite_registration_history
       SET deleted_at = NOW(3), deleted_by_user_id = ?
       WHERE id = ? AND invite_registration_id = ? AND deleted_at IS NULL`,
      [auth.user.id, Number(historyId), Number(id)],
    );
    if (!result.affectedRows) return jsonError("invite_registration_not_found", 404);
    return jsonOk({ deleted: true });
  } catch {
    return jsonError("internal_error", 500);
  }
}
