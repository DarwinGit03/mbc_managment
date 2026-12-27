import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { storageCollectionExists } from "@/lib/server/storage-collections";
import { findStorageDuplicate } from "@/lib/server/storage-duplicates";
import {
  removeStorageVideo,
  saveStorageVideo,
  storageVideoUploadError,
} from "@/lib/server/storage-files";
import { storageItemSchema } from "@/lib/validation/storage-item";

interface StorageRow extends RowDataPacket {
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
}

function present(row: StorageRow) {
  return {
    id: row.id,
    itemType: row.item_type,
    title: row.title,
    description: row.description,
    speaker: row.speaker,
    itemDate: row.item_date,
    externalUrl: row.external_url,
    videoUrl: row.file_key ? `/api/storage/${row.id}/media` : null,
    fileMime: row.file_mime,
    fileSize: row.file_size === null ? null : Number(row.file_size),
    singers: row.singers,
    sermonTypeId: row.sermon_type_id,
    sermonTypeName: row.sermon_type_name,
    folderId: row.folder_id,
    folderName: row.folder_name,
    seriesId: row.series_id,
    seriesName: row.series_name,
    createdAt: row.created_at,
  };
}

export async function GET(request: Request) {
  const auth = await requireSession(undefined, "storage");
  if ("response" in auth) return auth.response;

  const params = new URL(request.url).searchParams;
  const itemType = params.get("type");
  const query = (params.get("q") ?? "").trim().slice(0, 100);
  const folderIdFilter = params.get("folderId") ?? "";
  const sermonTypeIdFilter = params.get("sermonTypeId") ?? "";
  const seriesIdFilter = params.get("seriesId") ?? "";
  const itemIdFilter = params.get("itemId") ?? "";
  const sort = params.get("sort") ?? "date_desc";
  const sortColumns: Record<string, string> = {
    date_desc: "item_date DESC, updated_at DESC",
    date_asc: "item_date ASC, updated_at DESC",
    title_asc: "title ASC",
    title_desc: "title DESC",
    singers_asc: "singers ASC, title ASC",
    folder_asc: "folder_name ASC, title ASC",
    type_asc: "sermon_type.name ASC, title ASC",
    series_asc: "series_name ASC, title ASC",
    speaker_asc: "speaker ASC, title ASC",
  };
  if (itemType && itemType !== "video" && itemType !== "sermon_topic") {
    return jsonError("invalid_query", 400);
  }
  if (!Object.hasOwn(sortColumns, sort)) return jsonError("invalid_query", 400);

  try {
    const conditions = ["deleted_at IS NULL"];
    const values: (string | number)[] = [];
    if (itemIdFilter) {
      if (!/^[1-9]\d*$/.test(itemIdFilter)) return jsonError("invalid_query", 400);
      conditions.push("storage_items.id = ?");
      values.push(Number(itemIdFilter));
    }
    if (itemType) {
      conditions.push("item_type = ?");
      values.push(itemType);
    }
    if (query) {
      conditions.push("(title LIKE ? OR description LIKE ? OR speaker LIKE ? OR singers LIKE ?)");
      const search = `%${query}%`;
      values.push(search, search, search, search);
    }
    if (itemType === "video" && folderIdFilter) {
      if (!/^[1-9]\d*$/.test(folderIdFilter)) return jsonError("invalid_query", 400);
      conditions.push("folder_id = ?");
      values.push(Number(folderIdFilter));
    }
    if (itemType === "sermon_topic" && sermonTypeIdFilter) {
      if (!/^[1-9]\d*$/.test(sermonTypeIdFilter)) return jsonError("invalid_query", 400);
      conditions.push("sermon_type_id = ?");
      values.push(Number(sermonTypeIdFilter));
    }
    if (itemType === "sermon_topic" && seriesIdFilter) {
      if (!/^[1-9]\d*$/.test(seriesIdFilter)) return jsonError("invalid_query", 400);
      conditions.push("series_id = ?");
      values.push(Number(seriesIdFilter));
    }
    const [rows] = await db.execute<StorageRow[]>(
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
       WHERE ${conditions.join(" AND ")}
       ORDER BY ${sortColumns[sort]}, storage_items.id DESC
       LIMIT 200`,
      values,
    );
    return jsonOk({ items: rows.map(present), truncated: rows.length === 200 });
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function POST(request: Request) {
  const auth = await requireSession(undefined, "storage", "create");
  if ("response" in auth) return auth.response;
  const contentLength = Number(request.headers.get("content-length"));
  if (contentLength > 101 * 1024 * 1024) return jsonError("storage_video_size", 413);

  let fileKey: string | null = null;
  let recordCreated = false;
  try {
    const form = await request.formData();
    const raw = {
      itemType: form.get("itemType"),
      title: form.get("title"),
      singers: form.get("singers") || null,
      sermonTypeId: form.get("sermonTypeId"),
      folderId: form.get("folderId"),
      seriesId: form.get("seriesId"),
      description: form.get("description") || null,
      speaker: form.get("speaker") || null,
      itemDate: form.get("itemDate") || null,
      externalUrl: form.get("externalUrl") || null,
    };
    const parsed = storageItemSchema.safeParse(raw);
    if (!parsed.success) return jsonError("invalid_request", 400);
    const item = parsed.data;
    const fileValue = form.get("video");
    const file = fileValue instanceof File && fileValue.size > 0 ? fileValue : null;
    if (parsed.data.itemType === "sermon_topic" && file) {
      return jsonError("invalid_request", 400);
    }
    if (parsed.data.itemType === "sermon_topic" && !parsed.data.externalUrl) {
      return jsonError("storage_url_invalid", 400);
    }
    if (parsed.data.itemType === "video" && !file && !parsed.data.externalUrl) {
      return jsonError("storage_video_required", 400);
    }
    if (parsed.data.itemType === "video" && file && parsed.data.externalUrl) {
      return jsonError("invalid_request", 400);
    }
    if (
      (item.itemType === "video" && !(await storageCollectionExists(item.folderId, "folder"))) ||
      (item.itemType === "sermon_topic" &&
        (!(await storageCollectionExists(item.seriesId, "series")) ||
          (item.sermonTypeId !== null &&
            !(await storageCollectionExists(item.sermonTypeId, "sermon_type")))))
    ) {
      return jsonError("invalid_request", 400);
    }
    const duplicate = await findStorageDuplicate({
      itemType: item.itemType,
      title: item.title,
      singers: item.singers,
      sermonTypeId: item.sermonTypeId,
      seriesId: item.seriesId,
      speaker: item.speaker,
      itemDate: item.itemDate,
    });
    if (duplicate) return jsonOk({ duplicate: true, item: present(duplicate) });
    const uploaded = file ? await saveStorageVideo(file) : null;
    fileKey = uploaded?.fileKey ?? null;
    const [result] = await db.execute<ResultSetHeader>(
      `INSERT INTO storage_items
         (item_type, title, singers, sermon_type_id, folder_id, series_id,
          description, speaker, item_date, external_url, file_key, file_mime,
          file_size, created_by_user_id, updated_by_user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        item.itemType,
        item.title,
        item.singers ?? null,
        item.itemType === "sermon_topic" ? (item.sermonTypeId ?? null) : null,
        item.itemType === "video" ? (item.folderId ?? null) : null,
        item.itemType === "sermon_topic" ? (item.seriesId ?? null) : null,
        item.description ?? null,
        item.speaker ?? null,
        item.itemDate ?? null,
        item.externalUrl ?? null,
        uploaded?.fileKey ?? null,
        uploaded?.mimeType ?? null,
        uploaded?.fileSize ?? null,
        auth.user.id,
        auth.user.id,
      ],
    );
    recordCreated = true;
    const [rows] = await db.execute<StorageRow[]>(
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
       WHERE storage_items.id = ? AND storage_items.deleted_at IS NULL LIMIT 1`,
      [result.insertId],
    );
    if (!rows[0]) throw new Error("storage_item_not_found");
    return jsonOk({ item: present(rows[0]) }, 201);
  } catch (error) {
    if (fileKey && !recordCreated) await removeStorageVideo(fileKey).catch(() => undefined);
    const uploadError = storageVideoUploadError(error);
    if (uploadError) return jsonError(uploadError, 400);
    return jsonError("internal_error", 500);
  }
}
