import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { purgeExpiredRecycleBinItems } from "@/lib/server/recycle-bin";

interface RecycleBinRow extends RowDataPacket {
  record_type: string;
  id: number;
  label: string;
  deleted_at: string;
  expires_at: string;
  deleted_by: string | null;
}

export async function GET() {
  const auth = await requireSession(["admin"]);
  if ("response" in auth) return auth.response;
  try {
    await purgeExpiredRecycleBinItems();
    const [rows] = await db.execute<RecycleBinRow[]>(
      `SELECT record_type, id, label,
              DATE_FORMAT(deleted_at, '%Y-%m-%d %H:%i:%s') AS deleted_at,
              DATE_FORMAT(DATE_ADD(deleted_at, INTERVAL 30 DAY), '%Y-%m-%d %H:%i:%s') AS expires_at,
              deleted_by
       FROM (
         SELECT 'member' AS record_type, item.id,
                CONCAT(item.first_name, ' ', item.last_name) AS label, item.deleted_at,
                deleter.display_name AS deleted_by
         FROM members item LEFT JOIN users deleter ON deleter.id = item.deleted_by_user_id
         WHERE item.deleted_at IS NOT NULL
         UNION ALL
         SELECT 'event', item.id, item.title, item.deleted_at, deleter.display_name
         FROM events item LEFT JOIN users deleter ON deleter.id = item.deleted_by_user_id
         WHERE item.deleted_at IS NOT NULL
         UNION ALL
         SELECT 'invitee', item.id, CONCAT(item.first_name, ' ', COALESCE(item.surname, '')),
                item.deleted_at, deleter.display_name
         FROM invite_registrations item LEFT JOIN users deleter ON deleter.id = item.deleted_by_user_id
         WHERE item.deleted_at IS NOT NULL
         UNION ALL
         SELECT 'invite_history', item.id, item.activity_name, item.deleted_at, deleter.display_name
         FROM invite_registration_history item LEFT JOIN users deleter ON deleter.id = item.deleted_by_user_id
         WHERE item.deleted_at IS NOT NULL
         UNION ALL
         SELECT 'member_event_registration', item.id,
                CONCAT(member.first_name, ' ', member.last_name, ' · ', event.title),
                item.deleted_at, deleter.display_name
         FROM member_event_registrations item
         LEFT JOIN members member ON member.id = item.member_id
         LEFT JOIN events event ON event.id = item.event_id
         LEFT JOIN users deleter ON deleter.id = item.deleted_by_user_id
         WHERE item.deleted_at IS NOT NULL
         UNION ALL
         SELECT 'prayer_request', item.id, LEFT(item.message, 140), item.deleted_at, deleter.display_name
         FROM prayer_requests item LEFT JOIN users deleter ON deleter.id = item.deleted_by_user_id
         WHERE item.deleted_at IS NOT NULL
         UNION ALL
         SELECT 'ministry', item.id, item.name, item.deleted_at, deleter.display_name
         FROM ministries item LEFT JOIN users deleter ON deleter.id = item.deleted_by_user_id
         WHERE item.deleted_at IS NOT NULL
         UNION ALL
         SELECT 'sunday_school_student', item.id,
                CONCAT(item.first_name, ' ', item.last_name), item.deleted_at, deleter.display_name
         FROM sunday_school_students item LEFT JOIN users deleter ON deleter.id = item.deleted_by_user_id
         WHERE item.deleted_at IS NOT NULL
         UNION ALL
         SELECT 'storage', item.id, item.title, item.deleted_at, deleter.display_name
         FROM storage_items item LEFT JOIN users deleter ON deleter.id = item.deleted_by_user_id
         WHERE item.deleted_at IS NOT NULL
       ) deleted_items
       ORDER BY deleted_at DESC, record_type, id DESC`,
    );
    return jsonOk({
      items: rows.map((row) => ({
        type: row.record_type,
        id: row.id,
        label: row.label.trim(),
        deletedAt: row.deleted_at,
        expiresAt: row.expires_at,
        deletedBy: row.deleted_by,
      })),
    });
  } catch {
    return jsonError("internal_error", 500);
  }
}
