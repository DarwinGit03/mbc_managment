import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { z } from "zod";
import { db } from "@/lib/db";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { uppercaseText } from "@/lib/text-format";

interface ActivityRow extends RowDataPacket {
  id: number;
  name: string;
  created_by_name: string;
  created_at: string;
}

const createActivitySchema = z.object({
  name: z.string().trim().min(1, "Enter an activity name.").max(200).transform(uppercaseText),
});

export async function GET() {
  const auth = await requireSession(undefined, "invite_registrations");
  if ("response" in auth) return auth.response;

  try {
    const [activities] = await db.execute<ActivityRow[]>(
      `SELECT id, name, created_by_name,
        DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at
      FROM invite_discipleship_activities
      ORDER BY name, id`,
    );
    return jsonOk({
      activities: activities.map((activity) => ({
        id: activity.id,
        name: activity.name,
        createdByName: activity.created_by_name,
        createdAt: activity.created_at,
      })),
    });
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function POST(request: Request) {
  const auth = await requireSession(["admin", "leader"], "invite_registrations", "create");
  if ("response" in auth) return auth.response;
  const parsed = await parseJson(request, createActivitySchema);
  if (!parsed.success) return parsed.response;

  try {
    const [existing] = await db.execute<(RowDataPacket & { id: number })[]>(
      "SELECT id FROM invite_discipleship_activities WHERE name = ? LIMIT 1",
      [parsed.data.name],
    );
    if (existing[0]) return jsonError("discipleship_activity_exists", 409);

    const [result] = await db.execute<ResultSetHeader>(
      `INSERT INTO invite_discipleship_activities (name, created_by_user_id, created_by_name)
      VALUES (?, ?, ?)`,
      [parsed.data.name, auth.user.id, auth.user.displayName],
    );
    return jsonOk({ id: result.insertId, name: parsed.data.name }, 201);
  } catch (cause) {
    if (
      typeof cause === "object" &&
      cause !== null &&
      "code" in cause &&
      cause.code === "ER_DUP_ENTRY"
    ) {
      return jsonError("discipleship_activity_exists", 409);
    }
    return jsonError("internal_error", 500);
  }
}
