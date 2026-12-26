import type { RowDataPacket } from "mysql2";
import type { EventStatus } from "@/lib/domain";
import { db } from "@/lib/db";
import type { ChurchEvent } from "@/types/chms";

export interface EventRow extends RowDataPacket {
  id: number;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string | null;
  location: string | null;
  registration_url: string | null;
  status: EventStatus;
  is_public: number;
  image_path: string | null;
  created_at: string;
  updated_at: string;
}

const eventColumns = `id, title, description,
  DATE_FORMAT(starts_at, '%Y-%m-%dT%H:%i:%s.000Z') AS starts_at,
  IF(ends_at IS NULL, NULL, DATE_FORMAT(ends_at, '%Y-%m-%dT%H:%i:%s.000Z')) AS ends_at,
  location, registration_url, status, is_public, image_path,
  DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%s.000Z') AS created_at,
  DATE_FORMAT(updated_at, '%Y-%m-%dT%H:%i:%s.000Z') AS updated_at`;

export function toEvent(row: EventRow): ChurchEvent {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    startsAt: new Date(row.starts_at),
    endsAt: row.ends_at ? new Date(row.ends_at) : null,
    location: row.location,
    registrationUrl: row.registration_url,
    status: row.status,
    isPublic: Boolean(row.is_public),
    imageUrl: row.image_path,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

export async function findEvent(id: number): Promise<ChurchEvent | null> {
  const [rows] = await db.execute<EventRow[]>(
    `SELECT ${eventColumns} FROM events WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
    [id],
  );
  return rows[0] ? toEvent(rows[0]) : null;
}

export async function synchronizeEventStatuses(): Promise<void> {
  // Event datetimes are stored in UTC; the church calendar uses Asia/Manila (UTC+8).
  await db.execute(
    `UPDATE events
     SET status = 'completed'
     WHERE status IN ('upcoming', 'ongoing')
       AND deleted_at IS NULL
       AND (
         (ends_at IS NOT NULL AND ends_at <= UTC_TIMESTAMP(3))
         OR (
           ends_at IS NULL
           AND DATE(DATE_ADD(starts_at, INTERVAL 8 HOUR))
             < DATE(DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 8 HOUR))
         )
       )`,
  );
  await db.execute(
    `UPDATE events
     SET status = 'ongoing'
     WHERE status = 'upcoming'
       AND deleted_at IS NULL
       AND DATE(DATE_ADD(starts_at, INTERVAL 8 HOUR))
         <= DATE(DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 8 HOUR))
       AND (ends_at IS NULL OR ends_at > UTC_TIMESTAMP(3))`,
  );
}

export function toSqlDateTime(value: string): string {
  return new Date(value).toISOString().slice(0, 23).replace("T", " ");
}

export { eventColumns };
