import type { ResultSetHeader } from "mysql2";
import { db } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import {
  isRecycleBinType,
  permanentlyDeleteRecycleBinItem,
  purgeExpiredRecycleBinItems,
  RECYCLE_BIN_TABLES,
} from "@/lib/server/recycle-bin";

type Context = { params: Promise<{ type: string; id: string }> };

async function parseTarget(context: Context) {
  const { type, id: rawId } = await context.params;
  const id = Number(rawId);
  if (!isRecycleBinType(type) || !/^[1-9]\d*$/.test(rawId) || !Number.isSafeInteger(id))
    return null;
  return { type, table: RECYCLE_BIN_TABLES[type], id };
}

export async function PATCH(_request: Request, context: Context) {
  const auth = await requireSession(["admin"]);
  if ("response" in auth) return auth.response;
  const target = await parseTarget(context);
  if (!target) return jsonError("recycle_bin_item_not_found", 404);
  try {
    await purgeExpiredRecycleBinItems();
    const [result] = await db.execute<ResultSetHeader>(
      `UPDATE ${target.table} SET deleted_at = NULL, deleted_by_user_id = NULL
       WHERE id = ? AND deleted_at IS NOT NULL`,
      [target.id],
    );
    if (!result.affectedRows) return jsonError("recycle_bin_item_not_found", 404);
    return jsonOk({ restored: true });
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function DELETE(_request: Request, context: Context) {
  const auth = await requireSession(["admin"]);
  if ("response" in auth) return auth.response;
  const target = await parseTarget(context);
  if (!target) return jsonError("recycle_bin_item_not_found", 404);
  try {
    await purgeExpiredRecycleBinItems();
    const deleted = await permanentlyDeleteRecycleBinItem(target.table, target.id);
    if (!deleted) return jsonError("recycle_bin_item_not_found", 404);
    return jsonOk({ deleted: true });
  } catch {
    return jsonError("internal_error", 500);
  }
}
