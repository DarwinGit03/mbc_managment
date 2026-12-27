import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";

export type StorageDuplicateInput = {
  itemType: "video" | "sermon_topic";
  title: string;
  singers?: string | null;
  sermonTypeId?: number | null;
  seriesId?: number | null;
  speaker?: string | null;
  itemDate?: string | null;
};

export type StorageDuplicateRow = RowDataPacket & {
  id: number;
  item_type: "video" | "sermon_topic";
  title: string;
  description: string | null;
  speaker: string | null;
  item_date: string | null;
  external_url: string | null;
  file_key: string | null;
  file_mime: string | null;
  file_size: number | string | null;
  singers: string | null;
  sermon_type_id: number | null;
  sermon_type_name: string | null;
  folder_id: number | null;
  folder_name: string | null;
  series_id: number | null;
  series_name: string | null;
  created_at: string;
};

export async function findStorageDuplicate(input: StorageDuplicateInput, excludeId?: number) {
  const identityConditions =
    input.itemType === "video"
      ? `LOWER(TRIM(COALESCE(singers, ''))) = LOWER(?)
         AND item_date <=> ?`
      : `sermon_type_id <=> ?
         AND series_id <=> ?
         AND LOWER(TRIM(COALESCE(speaker, ''))) = LOWER(?)
         AND item_date <=> ?`;
  const identityValues =
    input.itemType === "video"
      ? [input.singers ?? "", input.itemDate ?? null]
      : [
          input.sermonTypeId ?? null,
          input.seriesId ?? null,
          input.speaker ?? "",
          input.itemDate ?? null,
        ];
  const excludeCondition = excludeId ? "AND storage_items.id <> ?" : "";
  const values: (string | number | null)[] = [input.itemType, input.title, ...identityValues];
  if (excludeId) values.push(excludeId);

  const [rows] = await db.execute<StorageDuplicateRow[]>(
    `SELECT storage_items.id, item_type, title, description, speaker,
            DATE_FORMAT(item_date, '%Y-%m-%d') AS item_date,
            external_url, file_key, file_mime, file_size, singers,
            storage_items.sermon_type_id, sermon_type.name AS sermon_type_name,
            folder_id, folder.name AS folder_name,
            series_id, series.name AS series_name,
            DATE_FORMAT(storage_items.created_at, '%Y-%m-%d %H:%i:%s') AS created_at
     FROM storage_items
     LEFT JOIN storage_collections folder
       ON folder.id = storage_items.folder_id AND folder.collection_type = 'folder'
     LEFT JOIN storage_collections sermon_type
       ON sermon_type.id = storage_items.sermon_type_id
      AND sermon_type.collection_type = 'sermon_type'
     LEFT JOIN storage_collections series
       ON series.id = storage_items.series_id AND series.collection_type = 'series'
     WHERE item_type = ?
       AND deleted_at IS NULL
       AND LOWER(TRIM(title)) = LOWER(?)
       AND ${identityConditions}
       ${excludeCondition}
     ORDER BY storage_items.id ASC
     LIMIT 1`,
    values,
  );
  return rows[0] ?? null;
}
