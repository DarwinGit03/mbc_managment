import type { RowDataPacket } from "mysql2";
import { connection } from "next/server";
import { db } from "@/lib/db";

export type PublicEvent = {
  id: number;
  title: string;
  description: string | null;
  startsAt: string;
  location: string | null;
  registrationUrl: string | null;
  imageUrl: string | null;
};

type PublicEventRow = RowDataPacket & PublicEvent;

export async function getUpcomingPublicEvents(): Promise<PublicEvent[] | null> {
  await connection();

  try {
    const [rows] = await db.execute<PublicEventRow[]>(
      `SELECT id, title, description,
              DATE_FORMAT(starts_at, '%Y-%m-%dT%H:%i:%s.000Z') AS startsAt,
              location, registration_url AS registrationUrl, image_path AS imageUrl
       FROM events
       WHERE is_public = 1
         AND status IN ('upcoming', 'ongoing')
         AND starts_at >= UTC_TIMESTAMP(3)
       ORDER BY starts_at ASC, id ASC
       LIMIT 12`,
    );
    return rows;
  } catch {
    return null;
  }
}

export type PublicPrayerRequest = {
  id: number;
  message: string;
  createdAt: string;
  comments: PublicPrayerComment[];
};

export type PublicPrayerComment = {
  id: number;
  displayName: string | null;
  message: string;
  createdAt: string;
};

type PublicPrayerRow = RowDataPacket & Omit<PublicPrayerRequest, "comments">;
type PublicPrayerCommentRow = RowDataPacket & {
  id: number;
  prayer_request_id: number;
  display_name: string | null;
  message: string;
  created_at: string;
};

export async function getPublicPrayerRequests(): Promise<PublicPrayerRequest[] | null> {
  await connection();

  try {
    const [rows] = await db.execute<PublicPrayerRow[]>(
      `SELECT id, message, DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%s.000Z') AS createdAt
       FROM prayer_requests
       WHERE visibility = 'public' AND status <> 'answered'
       ORDER BY created_at DESC, id DESC
       LIMIT 12`,
    );
    if (!rows.length) return [];

    const ids = rows.map((row) => row.id);
    const placeholders = ids.map(() => "?").join(", ");
    const [commentRows] = await db.execute<PublicPrayerCommentRow[]>(
      `SELECT id, prayer_request_id, display_name, message,
              DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%s.000Z') AS created_at
       FROM prayer_request_comments
       WHERE prayer_request_id IN (${placeholders})
       ORDER BY created_at ASC, id ASC`,
      ids,
    );
    const commentsByPrayer = new Map<number, PublicPrayerComment[]>();
    for (const comment of commentRows) {
      const comments = commentsByPrayer.get(comment.prayer_request_id) ?? [];
      comments.push({
        id: comment.id,
        displayName: comment.display_name,
        message: comment.message,
        createdAt: comment.created_at,
      });
      commentsByPrayer.set(comment.prayer_request_id, comments);
    }

    return rows.map((row) => ({
      ...row,
      comments: commentsByPrayer.get(row.id) ?? [],
    }));
  } catch {
    return null;
  }
}

function safeWebUrl(value: string | undefined): string | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export const churchDetails = {
  name: process.env.CHURCH_NAME?.trim() || "Maranatha Baptist Church",
  about:
    process.env.CHURCH_ABOUT?.trim() ||
    "A church community gathering to worship, grow in faith, and care for one another.",
  location: process.env.CHURCH_LOCATION?.trim() || null,
  contactPerson: process.env.CHURCH_CONTACT_PERSON?.trim() || null,
  phone: process.env.CHURCH_CONTACT_PHONE?.trim() || null,
  website: safeWebUrl(process.env.CHURCH_WEBSITE),
  facebook: safeWebUrl(process.env.CHURCH_FACEBOOK_URL),
  prayerTeam: process.env.CHURCH_PRAYER_TEAM?.trim() || "Church prayer team",
};
