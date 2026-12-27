import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { jsonError } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { storageVideoPath } from "@/lib/server/storage-files";

type Context = { params: Promise<{ id: string }> };
type MediaRow = RowDataPacket & { file_key: string; file_mime: string; file_size: number | string };

function parseRange(value: string | null, size: number) {
  if (!value) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(value.trim());
  if (!match || (!match[1] && !match[2])) return false;
  if (!match[1]) {
    const suffixLength = Number(match[2]);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) return false;
    return { start: Math.max(0, size - suffixLength), end: size - 1 };
  }
  const start = Number(match[1]);
  const end = match[2] ? Number(match[2]) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= size) {
    return false;
  }
  return { start, end: Math.min(end, size - 1) };
}

export async function GET(request: Request, context: Context) {
  const auth = await requireSession(undefined, "storage");
  if ("response" in auth) return auth.response;
  const { id: rawId } = await context.params;
  if (!/^[1-9]\d*$/.test(rawId)) return jsonError("not_found", 404);
  const id = Number(rawId);
  if (!Number.isSafeInteger(id)) return jsonError("not_found", 404);

  try {
    const [rows] = await db.execute<MediaRow[]>(
      `SELECT file_key, file_mime, file_size
       FROM storage_items
       WHERE id = ? AND item_type = 'video' AND file_key IS NOT NULL AND deleted_at IS NULL
       LIMIT 1`,
      [id],
    );
    const item = rows[0];
    if (!item) return jsonError("not_found", 404);
    const filePath = storageVideoPath(item.file_key);
    if (!filePath) return jsonError("not_found", 404);
    const fileInfo = await stat(filePath).catch(() => null);
    if (!fileInfo?.isFile()) return jsonError("not_found", 404);

    const range = parseRange(request.headers.get("range"), fileInfo.size);
    if (range === false) {
      return new Response(null, {
        status: 416,
        headers: {
          "Accept-Ranges": "bytes",
          "Content-Range": `bytes */${fileInfo.size}`,
          "Cache-Control": "private, no-store",
        },
      });
    }
    const start = range ? range.start : 0;
    const end = range ? range.end : fileInfo.size - 1;
    const stream = createReadStream(filePath, { start, end });
    const headers = new Headers({
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, no-store",
      "Content-Disposition": `inline; filename="special-number.${item.file_mime === "video/webm" ? "webm" : "mp4"}"`,
      "Content-Length": String(end - start + 1),
      "Content-Type": item.file_mime,
      "X-Content-Type-Options": "nosniff",
    });
    if (range) headers.set("Content-Range", `bytes ${start}-${end}/${fileInfo.size}`);
    return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, {
      status: range ? 206 : 200,
      headers,
    });
  } catch {
    return jsonError("internal_error", 500);
  }
}
