import type { ResultSetHeader } from "mysql2";
import { db } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import {
  isRecycleBinType,
  purgeExpiredRecycleBinItems,
  RECYCLE_BIN_TABLES,
  type RecycleBinType,
} from "@/lib/server/recycle-bin";

const MAX_BULK_RESTORE = 500;

export async function POST(request: Request) {
  const auth = await requireSession(["admin"]);
  if ("response" in auth) return auth.response;

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return jsonError("invalid_request", 400);
  }
  if (typeof payload !== "object" || payload === null || !("items" in payload)) {
    return jsonError("invalid_request", 400);
  }

  const requestedItems = (payload as { items?: unknown }).items;
  if (
    !Array.isArray(requestedItems) ||
    requestedItems.length === 0 ||
    requestedItems.length > MAX_BULK_RESTORE
  ) {
    return jsonError("invalid_request", 400);
  }

  const uniqueItems = new Map<string, { type: RecycleBinType; id: number }>();
  for (const item of requestedItems) {
    if (
      typeof item !== "object" ||
      item === null ||
      !("type" in item) ||
      !("id" in item) ||
      typeof item.type !== "string" ||
      !isRecycleBinType(item.type) ||
      typeof item.id !== "number" ||
      !Number.isSafeInteger(item.id) ||
      item.id < 1
    ) {
      return jsonError("invalid_request", 400);
    }
    uniqueItems.set(`${item.type}:${item.id}`, { type: item.type, id: item.id });
  }

  try {
    await purgeExpiredRecycleBinItems();
    const restored: Array<{ type: string; id: number }> = [];
    const missing: Array<{ type: string; id: number }> = [];
    const failed: Array<{ type: string; id: number }> = [];
    for (const item of uniqueItems.values()) {
      try {
        const [result] = await db.execute<ResultSetHeader>(
          `UPDATE ${RECYCLE_BIN_TABLES[item.type]}
           SET deleted_at = NULL, deleted_by_user_id = NULL
           WHERE id = ? AND deleted_at IS NOT NULL`,
          [item.id],
        );
        if (result.affectedRows) restored.push(item);
        else missing.push(item);
      } catch {
        failed.push(item);
      }
    }
    return jsonOk({ restored, missing, failed });
  } catch {
    return jsonError("internal_error", 500);
  }
}
