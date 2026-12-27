import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";

export type StorageCollectionType = "folder" | "series" | "sermon_type";

export async function storageCollectionExists(
  id: number | null | undefined,
  type: StorageCollectionType,
) {
  if (id === null || id === undefined) return true;
  const [rows] = await db.execute<RowDataPacket[]>(
    "SELECT id FROM storage_collections WHERE id = ? AND collection_type = ? LIMIT 1",
    [id, type],
  );
  return rows.length > 0;
}
