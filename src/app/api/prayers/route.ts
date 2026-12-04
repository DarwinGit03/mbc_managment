import type { RowDataPacket, ResultSetHeader } from "mysql2";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/server/session";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { prayerCreateSchema } from "@/lib/validation/prayer";
import { enforceRateLimit, rateLimitIdentifier } from "@/lib/server/rate-limit";

interface PrayerRow extends RowDataPacket {
  id: number;
  user_id: number;
  display_name: string;
  message: string;
  status: "new" | "praying" | "answered";
  created_at: Date;
}
const columns = `p.id, p.user_id, u.display_name, p.message, p.status, p.created_at`;

export async function GET() {
  const auth = await requireSession();
  if ("response" in auth) return auth.response;
  try {
    const staff = auth.user.role === "admin" || auth.user.role === "leader";
    const [rows] = await db.execute<PrayerRow[]>(
      `SELECT ${columns} FROM prayer_requests p INNER JOIN users u ON u.id = p.user_id ${staff ? "" : "WHERE p.user_id = ?"} ORDER BY p.created_at DESC LIMIT 200`,
      staff ? [] : [auth.user.id],
    );
    return jsonOk({
      requests: rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        displayName: r.display_name,
        message: r.message,
        status: r.status,
        createdAt: r.created_at,
      })),
    });
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function POST(request: Request) {
  const auth = await requireSession();
  if ("response" in auth) return auth.response;
  const ipLimit = await enforceRateLimit({
    scope: "prayer-ip",
    identifier: rateLimitIdentifier(request),
    limit: 30,
    windowMs: 10 * 60 * 1000,
  });
  if (ipLimit) return ipLimit;
  const userLimit = await enforceRateLimit({
    scope: "prayer-user",
    identifier: String(auth.user.id),
    limit: 5,
    windowMs: 10 * 60 * 1000,
  });
  if (userLimit) return userLimit;
  const parsed = await parseJson(request, prayerCreateSchema);
  if (!parsed.success) return parsed.response;
  try {
    const [result] = await db.execute<ResultSetHeader>(
      "INSERT INTO prayer_requests (user_id, message) VALUES (?, ?)",
      [auth.user.id, parsed.data.message],
    );
    return jsonOk(
      { request: { id: result.insertId, message: parsed.data.message, status: "new" } },
      201,
    );
  } catch {
    return jsonError("internal_error", 500);
  }
}
