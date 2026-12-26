import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { enforceRateLimit, rateLimitIdentifier } from "@/lib/server/rate-limit";
import { publicPrayerCommentSchema } from "@/lib/validation/prayer";

type RouteContext = { params: Promise<{ id: string }> };

interface PrayerExistsRow extends RowDataPacket {
  id: number;
}

export async function POST(request: Request, context: RouteContext) {
  const address = rateLimitIdentifier(request);
  if (process.env.NODE_ENV === "production" && address === "unknown") {
    return jsonError("public_prayer_unavailable", 503);
  }

  const limit = await enforceRateLimit({
    scope: "public-prayer-comment-ip",
    identifier: address,
    limit: 5,
    windowMs: 15 * 60 * 1000,
  });
  if (limit) return limit;

  const rawId = (await context.params).id;
  if (!/^[1-9]\d*$/.test(rawId) || !Number.isSafeInteger(Number(rawId))) {
    return jsonError("not_found", 404);
  }

  const parsed = await parseJson(request, publicPrayerCommentSchema);
  if (!parsed.success) return parsed.response;
  if (parsed.data.website.trim()) return jsonOk({ received: true }, 202);

  try {
    const [prayers] = await db.execute<PrayerExistsRow[]>(
      `SELECT id
       FROM prayer_requests
       WHERE id = ? AND deleted_at IS NULL AND visibility = 'public' AND status <> 'answered'
       LIMIT 1`,
      [Number(rawId)],
    );
    if (!prayers.length) return jsonError("not_found", 404);

    const [result] = await db.execute<ResultSetHeader>(
      `INSERT INTO prayer_request_comments
         (prayer_request_id, display_name, message)
       VALUES (?, ?, ?)`,
      [Number(rawId), parsed.data.name ?? null, parsed.data.message],
    );
    return jsonOk(
      {
        comment: {
          id: result.insertId,
          displayName: parsed.data.name ?? null,
          message: parsed.data.message,
          createdAt: new Date().toISOString(),
        },
      },
      201,
    );
  } catch {
    return jsonError("internal_error", 500);
  }
}
