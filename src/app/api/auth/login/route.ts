import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { issueSession } from "@/lib/server/session";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { loginSchema } from "@/lib/validation/auth";
import { enforceRateLimit, rateLimitIdentifier } from "@/lib/server/rate-limit";

interface LoginUserRow extends RowDataPacket {
  id: number;
  email: string | null;
  username: string;
  display_name: string;
  password_hash: string;
  role: string;
  is_active: number;
}

const DUMMY_PASSWORD_HASH = bcrypt.hash(randomBytes(32).toString("hex"), 8);

export async function POST(request: Request) {
  const ipLimit = await enforceRateLimit({
    scope: "login-ip",
    identifier: rateLimitIdentifier(request),
    limit: 30,
    windowMs: 15 * 60 * 1000,
  });
  if (ipLimit) return ipLimit;

  const parsed = await parseJson(request, loginSchema);
  if (!parsed.success) return parsed.response;

  const accountLimit = await enforceRateLimit({
    scope: "login-account",
    identifier: parsed.data.identifier.trim().toLowerCase(),
    limit: 10,
    windowMs: 15 * 60 * 1000,
  });
  if (accountLimit) return accountLimit;

  if (Buffer.byteLength(parsed.data.password, "utf8") > 72) {
    return jsonError("invalid_request", 400, [
      { field: "password", message: "must be at most 72 UTF-8 bytes." },
    ]);
  }

  try {
    const identifier = parsed.data.identifier.trim().toLowerCase();
    const [rows] = await db.execute<LoginUserRow[]>(
      `SELECT users.id, users.email, users.username, users.display_name,
         users.password_hash, users.role, users.is_active
       FROM users
       INNER JOIN access_roles AS access_role
         ON access_role.id = users.access_role_id AND access_role.is_active = 1
       WHERE users.email = ? OR users.username = ?
       LIMIT 1`,
      [identifier, identifier],
    );
    const user = rows[0];
    const hash = user?.password_hash ?? (await DUMMY_PASSWORD_HASH);
    const passwordMatches = await bcrypt.compare(parsed.data.password, hash);

    if (!user || !user.is_active || !passwordMatches) {
      return jsonError("invalid_credentials", 401);
    }

    await issueSession(user.id);
    return jsonOk({
      user: {
        id: user.id,
        email: user.email,
        displayName: user.display_name,
        role: user.role,
      },
    });
  } catch {
    return jsonError("internal_error", 500);
  }
}
