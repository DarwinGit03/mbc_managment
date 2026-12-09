import { db } from "@/lib/db";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { enforceRateLimit, rateLimitIdentifier } from "@/lib/server/rate-limit";
import { publicPrayerCreateSchema } from "@/lib/validation/prayer";

export async function POST(request: Request) {
  const address = rateLimitIdentifier(request);
  if (process.env.NODE_ENV === "production" && address === "unknown") {
    return jsonError("public_prayer_unavailable", 503);
  }

  const limit = await enforceRateLimit({
    scope: "public-prayer-ip",
    identifier: address,
    limit: 5,
    windowMs: 15 * 60 * 1000,
  });
  if (limit) return limit;

  const parsed = await parseJson(request, publicPrayerCreateSchema);
  if (!parsed.success) return parsed.response;

  // A filled honeypot receives a normal success response but is never stored.
  if (parsed.data.website.trim()) return jsonOk({ received: true }, 202);

  try {
    await db.execute(
      `INSERT INTO prayer_requests (user_id, guest_name, message, visibility)
       VALUES (NULL, ?, ?, ?)`,
      [parsed.data.name ?? null, parsed.data.message, parsed.data.visibility],
    );
    return jsonOk({ received: true }, 201);
  } catch {
    return jsonError("internal_error", 500);
  }
}
