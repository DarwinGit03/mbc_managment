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
import { storageItemUpdateSchema } from "@/lib/validation/storage-item";

type Context = { params: Promise<{ id: string }> };
type ItemRow = RowDataPacket & {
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

async function parseId(context: Context) {
  const { id } = await context.params;
  if (!/^[1-9]\d*$/.test(id)) return null;
  const number = Number(id);
  return Number.isSafeInteger(number) ? number : null;
}

function present(row: ItemRow) {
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

export async function PATCH(request: Request, context: Context) {
  const auth = await requireSession(undefined, "storage", "update");
  if ("response" in auth) return auth.response;
  const contentLength = Number(request.headers.get("content-length"));
  if (contentLength > 101 * 1024 * 1024) return jsonError("storage_video_size", 413);
  const id = await parseId(context);
  if (!id) return jsonError("storage_item_not_found", 404);

  let newFileKey: string | null = null;
  let updateCommitted = false;
  try {
    const form = await request.formData();
    const parsed = storageItemUpdateSchema.safeParse({
      title: form.get("title"),
      singers: form.get("singers") || null,
      sermonTypeId: form.get("sermonTypeId"),
      folderId: form.get("folderId"),
      seriesId: form.get("seriesId"),
      description: form.get("description") || null,
      speaker: form.get("speaker") || null,
      itemDate: form.get("itemDate") || null,
      externalUrl: form.get("externalUrl") || null,
    });
    if (!parsed.success) return jsonError("invalid_request", 400);
    const [rows] = await db.execute<ItemRow[]>(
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
      [id],
    );
    const existing = rows[0];
    if (!existing) return jsonError("storage_item_not_found", 404);

    const fileValue = form.get("video");
    const file = fileValue instanceof File && fileValue.size > 0 ? fileValue : null;
    const values = parsed.data;
    if (file && values.externalUrl) return jsonError("invalid_request", 400);
    if (existing.item_type === "sermon_topic" && !values.externalUrl) {
      return jsonError("storage_url_invalid", 400);
    }
    if (existing.item_type === "video" && !file && !values.externalUrl && !existing.file_key) {
      return jsonError("storage_video_required", 400);
    }
    if (
      (existing.item_type === "video" &&
        !(await storageCollectionExists(values.folderId, "folder"))) ||
      (existing.item_type === "sermon_topic" &&
        (!(await storageCollectionExists(values.seriesId, "series")) ||
          (values.sermonTypeId !== null &&
            !(await storageCollectionExists(values.sermonTypeId, "sermon_type")))))
    ) {
      return jsonError("invalid_request", 400);
    }
    const duplicate = await findStorageDuplicate(
      {
        itemType: existing.item_type,
        title: values.title,
        singers: values.singers,
        sermonTypeId: values.sermonTypeId,
        seriesId: values.seriesId,
        speaker: values.speaker,
        itemDate: values.itemDate,
      },
      id,
    );
    if (duplicate) return jsonOk({ duplicate: true, item: present(duplicate) });
    const uploaded = file ? await saveStorageVideo(file) : null;
    newFileKey = uploaded?.fileKey ?? null;
    const nextFileKey = uploaded?.fileKey ?? (values.externalUrl ? null : existing.file_key);
    await db.execute<ResultSetHeader>(
      `UPDATE storage_items
       SET title = ?, singers = ?, sermon_type = ?, sermon_type_id = ?, folder_id = ?, series_id = ?,
           description = ?, speaker = ?, item_date = ?, external_url = ?, file_key = ?,
           file_mime = ?, file_size = ?, updated_by_user_id = ?
       WHERE id = ? AND deleted_at IS NULL`,
      [
        values.title,
        existing.item_type === "video" ? (values.singers ?? null) : null,
        null,
        existing.item_type === "sermon_topic" ? (values.sermonTypeId ?? null) : null,
        existing.item_type === "video" ? (values.folderId ?? null) : null,
        existing.item_type === "sermon_topic" ? (values.seriesId ?? null) : null,
        values.description ?? null,
        values.speaker ?? null,
        values.itemDate ?? null,
        values.externalUrl ?? null,
        nextFileKey,
        uploaded?.mimeType ?? (nextFileKey ? existing.file_mime : null),
        uploaded?.fileSize ?? (nextFileKey ? existing.file_size : null),
        auth.user.id,
        id,
      ],
    );
    updateCommitted = true;
    if (existing.file_key && existing.file_key !== nextFileKey) {
      await removeStorageVideo(existing.file_key).catch(() => undefined);
    }
    const [updatedRows] = await db.execute<ItemRow[]>(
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
      [id],
    );
    return updatedRows[0]
      ? jsonOk({ item: present(updatedRows[0]) })
      : jsonError("storage_item_not_found", 404);
  } catch (error) {
    if (newFileKey && !updateCommitted) await removeStorageVideo(newFileKey).catch(() => undefined);
    const uploadError = storageVideoUploadError(error);
    if (uploadError) return jsonError(uploadError, 400);
    return jsonError("internal_error", 500);
  }
}

export async function DELETE(_request: Request, context: Context) {
  const auth = await requireSession(undefined, "storage", "delete");
  if ("response" in auth) return auth.response;
  const id = await parseId(context);
  if (!id) return jsonError("storage_item_not_found", 404);
  try {
    const [result] = await db.execute<ResultSetHeader>(
      `UPDATE storage_items SET deleted_at = CURRENT_TIMESTAMP(3), deleted_by_user_id = ?
       WHERE id = ? AND deleted_at IS NULL`,
      [auth.user.id, id],
    );
    if (!result.affectedRows) return jsonError("storage_item_not_found", 404);
    return jsonOk({ deleted: true });
  } catch {
    return jsonError("internal_error", 500);
  }
}
