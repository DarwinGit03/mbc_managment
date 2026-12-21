import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { sendPasswordRecoveryCode, canSendMail } from "@/lib/server/email";
import { enforceRateLimit, rateLimitIdentifier } from "@/lib/server/rate-limit";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { passwordRecoveryRequestSchema } from "@/lib/validation/password-recovery";

interface RecoveryUserRow extends RowDataPacket {
  id: number;
  email: string;
  display_name: string;
}

const GENERIC_RESPONSE = {
  message: "If an active account matches that email, a verification code will arrive shortly.",
};

export async function POST(request: Request) {
  const ipLimit = await enforceRateLimit({
    scope: "password-recovery-request-ip",
    identifier: rateLimitIdentifier(request),
    limit: 10,
    windowMs: 15 * 60 * 1000,
  });
  if (ipLimit) return ipLimit;

  const parsed = await parseJson(request, passwordRecoveryRequestSchema);
  if (!parsed.success) return parsed.response;

  const email = parsed.data.email.toLowerCase();
  const accountLimit = await enforceRateLimit({
    scope: "password-recovery-request-email",
    identifier: email,
    limit: 3,
    windowMs: 60 * 60 * 1000,
  });
  if (accountLimit) return accountLimit;

  if (!canSendMail()) return jsonError("recovery_unavailable", 503);

  try {
    const [users] = await db.execute<RecoveryUserRow[]>(
      `SELECT users.id, users.email, users.display_name
       FROM users
       INNER JOIN access_roles AS access_role
         ON access_role.id = users.access_role_id AND access_role.is_active = 1
       WHERE LOWER(users.email) = ? AND users.is_active = 1
       LIMIT 1`,
      [email],
    );
    const user = users[0];
    if (!user?.email) return jsonOk(GENERIC_RESPONSE);

    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    const codeHash = await bcrypt.hash(code, 12);
    await db.execute(
      `INSERT INTO password_reset_codes (user_id, code_hash, attempt_count, expires_at)
       VALUES (?, ?, 0, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 5 MINUTE))
       ON DUPLICATE KEY UPDATE
         code_hash = VALUES(code_hash),
         attempt_count = 0,
         expires_at = VALUES(expires_at),
         created_at = UTC_TIMESTAMP(3)`,
      [user.id, codeHash],
    );

    try {
      await sendPasswordRecoveryCode({ to: user.email, name: user.display_name, code });
    } catch {
      await db.execute("DELETE FROM password_reset_codes WHERE user_id = ? AND code_hash = ?", [
        user.id,
        codeHash,
      ]);
      console.error("Password recovery email delivery failed.");
    }

    return jsonOk(GENERIC_RESPONSE);
  } catch {
    return jsonError("internal_error", 500);
  }
}
