import { createHash } from "node:crypto";
import type { ResultSetHeader } from "mysql2";
import { db } from "@/lib/db";

type RateLimit = {
  scope: string;
  identifier: string;
  limit: number;
  windowMs: number;
};

function bucketHash(scope: string, identifier: string) {
  return createHash("sha256").update(`${scope}:${identifier}`).digest("hex");
}

function clientAddress(request: Request) {
  const configuredHeader = process.env.TRUSTED_PROXY_IP_HEADER?.toLowerCase();
  const headerName =
    process.env.NODE_ENV !== "production"
      ? configuredHeader || "x-forwarded-for"
      : configuredHeader;

  if (headerName !== "x-forwarded-for" && headerName !== "x-real-ip") {
    return "unknown";
  }

  const rawAddress = request.headers.get(headerName)?.split(",")[0]?.trim();
  if (!rawAddress || rawAddress.length > 64) return "unknown";

  return rawAddress;
}

export async function enforceRateLimit({ scope, identifier, limit, windowMs }: RateLimit) {
  const now = Date.now();
  const windowStartMs = Math.floor(now / windowMs) * windowMs;
  const windowStart = new Date(windowStartMs);
  const expiresAt = new Date(windowStartMs + windowMs * 2);
  const key = bucketHash(scope, identifier);

  try {
    const [result] = await db.execute<ResultSetHeader>(
      `INSERT INTO api_rate_limits (bucket_hash, window_started_at, request_count, expires_at)
       VALUES (?, ?, LAST_INSERT_ID(1), ?)
       ON DUPLICATE KEY UPDATE
         request_count = IF(
           window_started_at = ?,
           LAST_INSERT_ID(request_count + 1),
           LAST_INSERT_ID(1)
         ),
         window_started_at = ?,
         expires_at = ?`,
      [key, windowStart, expiresAt, windowStart, windowStart, expiresAt],
    );

    if (Math.random() < 0.01) {
      try {
        await db.execute(
          "DELETE FROM api_rate_limits WHERE expires_at < CURRENT_TIMESTAMP LIMIT 500",
        );
      } catch {
        // Expired bucket cleanup is best effort; it must not interrupt API traffic.
      }
    }

    const count = Number(result.insertId);
    if (count <= limit) return null;

    const retryAfter = Math.max(1, Math.ceil((windowStartMs + windowMs - now) / 1000));
    return Response.json(
      { error: "rate_limited", message: "Too many requests. Please try again shortly." },
      {
        status: 429,
        headers: {
          "Retry-After": String(retryAfter),
          "X-RateLimit-Limit": String(limit),
          "X-RateLimit-Remaining": "0",
        },
      },
    );
  } catch {
    return Response.json(
      { error: "rate_limit_unavailable", message: "This service is temporarily unavailable." },
      { status: 503, headers: { "Retry-After": "30" } },
    );
  }
}

export function rateLimitIdentifier(request: Request) {
  return clientAddress(request);
}
