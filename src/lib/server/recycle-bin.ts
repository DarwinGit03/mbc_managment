import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { removeEventImage } from "@/lib/server/event-images";
import { removeProfileImage } from "@/lib/server/profile-images";
import { removeStorageVideo } from "@/lib/server/storage-files";

export const RECYCLE_BIN_TABLES = {
  member: "members",
  event: "events",
  invitee: "invite_registrations",
  invite_history: "invite_registration_history",
  member_event_registration: "member_event_registrations",
  prayer_request: "prayer_requests",
  ministry: "ministries",
  sunday_school_student: "sunday_school_students",
  storage: "storage_items",
} as const;

export type RecycleBinType = keyof typeof RECYCLE_BIN_TABLES;

export function isRecycleBinType(value: string): value is RecycleBinType {
  return Object.hasOwn(RECYCLE_BIN_TABLES, value);
}

export async function purgeExpiredRecycleBinItems() {
  for (const table of Object.values(RECYCLE_BIN_TABLES)) {
    const [items] = await db.execute<
      (RowDataPacket & { id: number; image_key?: string | null; file_key?: string | null })[]
    >(
      table === "members" || table === "sunday_school_students"
        ? `SELECT id, profile_image_key AS image_key FROM ${table}
           WHERE deleted_at IS NOT NULL AND deleted_at <= DATE_SUB(NOW(3), INTERVAL 30 DAY)`
        : table === "storage_items"
          ? `SELECT id, file_key FROM ${table}
             WHERE deleted_at IS NOT NULL AND deleted_at <= DATE_SUB(NOW(3), INTERVAL 30 DAY)`
          : `SELECT id FROM ${table}
           WHERE deleted_at IS NOT NULL AND deleted_at <= DATE_SUB(NOW(3), INTERVAL 30 DAY)`,
    );
    for (const item of items) await permanentlyDeleteRecycleBinItem(table, item.id);
  }
}

export async function permanentlyDeleteRecycleBinItem(
  table: (typeof RECYCLE_BIN_TABLES)[RecycleBinType],
  id: number,
) {
  if (table === "members" || table === "sunday_school_students") {
    const [items] = await db.execute<(RowDataPacket & { image_key: string | null })[]>(
      `SELECT profile_image_key AS image_key FROM ${table} WHERE id = ? AND deleted_at IS NOT NULL`,
      [id],
    );
    const imageKey = items[0]?.image_key ?? null;
    if (imageKey) {
      const [references] = await db.execute<RowDataPacket[]>(
        table === "members"
          ? `SELECT id FROM members WHERE profile_image_key = ? AND id <> ?
             UNION ALL SELECT id FROM sunday_school_students WHERE profile_image_key = ? LIMIT 1`
          : `SELECT id FROM members WHERE profile_image_key = ?
             UNION ALL SELECT id FROM sunday_school_students WHERE profile_image_key = ? AND id <> ? LIMIT 1`,
        table === "members" ? [imageKey, id, imageKey] : [imageKey, imageKey, id],
      );
      if (!references.length) await removeProfileImage(imageKey).catch(() => undefined);
    }
  } else if (table === "events") {
    const [items] = await db.execute<(RowDataPacket & { image_path: string | null })[]>(
      "SELECT image_path FROM events WHERE id = ? AND deleted_at IS NOT NULL",
      [id],
    );
    await removeEventImage(items[0]?.image_path ?? null).catch(() => undefined);
  } else if (table === "storage_items") {
    const [items] = await db.execute<(RowDataPacket & { file_key: string | null })[]>(
      "SELECT file_key FROM storage_items WHERE id = ? AND deleted_at IS NOT NULL",
      [id],
    );
    await removeStorageVideo(items[0]?.file_key ?? null).catch(() => undefined);
  }
  const [result] = await db.execute<ResultSetHeader>(
    `DELETE FROM ${table} WHERE id = ? AND deleted_at IS NOT NULL`,
    [id],
  );
  return result.affectedRows;
}
