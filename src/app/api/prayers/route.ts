import type { RowDataPacket, ResultSetHeader } from "mysql2";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/server/session";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { prayerCreateSchema, prayerListQuerySchema } from "@/lib/validation/prayer";
import { TABLE_PAGE_SIZE } from "@/lib/table-config";

interface PrayerCountRow extends RowDataPacket {
  total_items: number;
}
import { enforceRateLimit, rateLimitIdentifier } from "@/lib/server/rate-limit";

interface PrayerRow extends RowDataPacket {
  id: number;
  user_id: number | null;
  display_name: string;
  message: string;
  status: "new" | "praying" | "answered";
  visibility: "private" | "public";
  created_at: Date;
}
interface PrayerCommentRow extends RowDataPacket {
  id: number;
  prayer_request_id: number;
  display_name: string | null;
  message: string;
  created_at: Date;
}
const columns = `p.id, p.user_id,
  COALESCE(u.display_name, NULLIF(p.guest_name, ''), 'Anonymous visitor') AS display_name,
  p.message, p.status, p.visibility, p.created_at`;

export async function GET(request: Request) {
  const auth = await requireSession(undefined, "prayers");
  if ("response" in auth) return auth.response;
  const url = new URL(request.url);
  const parsedQuery = prayerListQuerySchema.safeParse({
    page: url.searchParams.get("page") ?? undefined,
    q: url.searchParams.get("q") ?? undefined,
    bucket: url.searchParams.get("bucket") ?? undefined,
  });
  if (!parsedQuery.success) return jsonError("invalid_query", 400);

  try {
    const staff = auth.user.role === "admin" || auth.user.role === "leader";
    const filters = [staff ? "1 = 1" : "p.user_id = ? AND p.visibility = 'public'"];
    filters.push("p.deleted_at IS NULL");
    const values: (number | string)[] = staff ? [] : [auth.user.id];
    filters.push(
      parsedQuery.data.bucket === "answered"
        ? "p.status = 'answered'"
        : "p.status IN ('new', 'praying')",
    );
    if (parsedQuery.data.q) {
      filters.push(
        `(p.message LIKE ? OR COALESCE(u.display_name, NULLIF(p.guest_name, ''), 'Anonymous visitor') LIKE ?)`,
      );
      const searchValue = `%${parsedQuery.data.q}%`;
      values.push(searchValue, searchValue);
    }
    const where = filters.join(" AND ");
    const [countRows] = await db.execute<PrayerCountRow[]>(
      `SELECT COUNT(*) AS total_items
       FROM prayer_requests p
       LEFT JOIN users u ON u.id = p.user_id
       WHERE ${where}`,
      values,
    );
    const totalItems = Number(countRows[0]?.total_items ?? 0);
    const pageCount = Math.max(1, Math.ceil(totalItems / TABLE_PAGE_SIZE));
    const page = Math.min(parsedQuery.data.page, pageCount);
    const [rows] = await db.execute<PrayerRow[]>(
      `SELECT ${columns}
       FROM prayer_requests p
       LEFT JOIN users u ON u.id = p.user_id
       WHERE ${where}
       ORDER BY p.updated_at DESC, p.created_at DESC, p.id DESC
       LIMIT ? OFFSET ?`,
      [...values, TABLE_PAGE_SIZE, (page - 1) * TABLE_PAGE_SIZE],
    );
    const publicRequestIds = rows.filter((row) => row.visibility === "public").map((row) => row.id);
    const commentsByRequest = new Map<number, PrayerCommentRow[]>();
    if (publicRequestIds.length > 0) {
      const placeholders = publicRequestIds.map(() => "?").join(", ");
      const [comments] = await db.execute<PrayerCommentRow[]>(
        `SELECT id, prayer_request_id, display_name, message, created_at
         FROM prayer_request_comments
         WHERE prayer_request_id IN (${placeholders})
         ORDER BY created_at ASC, id ASC`,
        publicRequestIds,
      );
      for (const comment of comments) {
        const requestComments = commentsByRequest.get(comment.prayer_request_id) ?? [];
        requestComments.push(comment);
        commentsByRequest.set(comment.prayer_request_id, requestComments);
      }
    }
    return jsonOk({
      page,
      pageSize: TABLE_PAGE_SIZE,
      totalItems,
      requests: rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        displayName: r.display_name,
        message: r.message,
        status: r.status,
        visibility: r.visibility,
        createdAt: r.created_at,
        comments: (commentsByRequest.get(r.id) ?? []).map((comment) => ({
          id: comment.id,
          displayName: comment.display_name,
          message: comment.message,
          createdAt: comment.created_at,
        })),
      })),
    });
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function POST(request: Request) {
  const auth = await requireSession(undefined, "prayers", "create");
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
      "INSERT INTO prayer_requests (user_id, message, visibility) VALUES (?, ?, ?)",
      [auth.user.id, parsed.data.message, parsed.data.visibility],
    );
    return jsonOk(
      {
        request: {
          id: result.insertId,
          message: parsed.data.message,
          status: "new",
          visibility: parsed.data.visibility,
        },
      },
      201,
    );
  } catch {
    return jsonError("internal_error", 500);
  }
}
