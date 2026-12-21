import bcrypt from "bcryptjs";
import type { RowDataPacket, ResultSetHeader } from "mysql2";
import { db } from "@/lib/db";
import { enforceRateLimit, rateLimitIdentifier } from "@/lib/server/rate-limit";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { passwordRecoveryCodeSchema } from "@/lib/validation/password-recovery";

interface RecoveryCodeRow extends RowDataPacket {
  user_id: number;
  code_hash: string;
}

const DUMMY_CODE_HASH = bcrypt.hash("recovery-code-timing-protection", 12);

export async function POST(request: Request) {
  const ipLimit = await enforceRateLimit({
    scope: "password-recovery-verify-ip",
    identifier: rateLimitIdentifier(request),
    limit: 30,
    windowMs: 15 * 60 * 1000,
  });
  if (ipLimit) return ipLimit;

  const parsed = await parseJson(request, passwordRecoveryCodeSchema);
  if (!parsed.success) return parsed.response;
  const email = parsed.data.email.toLowerCase();

  const accountLimit = await enforceRateLimit({
    scope: "password-recovery-verify-email",
    identifier: email,
    limit: 10,
    windowMs: 15 * 60 * 1000,
  });
  if (accountLimit) return accountLimit;

  try {
    const [rows] = await db.execute<RecoveryCodeRow[]>(
      `SELECT reset_code.user_id, reset_code.code_hash
       FROM password_reset_codes AS reset_code
       INNER JOIN users ON users.id = reset_code.user_id
       INNER JOIN access_roles AS access_role
         ON access_role.id = users.access_role_id AND access_role.is_active = 1
       WHERE LOWER(users.email) = ?
         AND users.is_active = 1
         AND reset_code.expires_at > UTC_TIMESTAMP(3)
         AND reset_code.attempt_count < 5
       LIMIT 1`,
      [email],
    );
    const row = rows[0];
    const matches = await bcrypt.compare(
      parsed.data.code,
      row?.code_hash ?? (await DUMMY_CODE_HASH),
    );
    if (!row || !matches) {
      if (row) {
        await db.execute<ResultSetHeader>(
          `UPDATE password_reset_codes
           SET attempt_count = attempt_count + 1
           WHERE user_id = ? AND attempt_count < 5 AND expires_at > UTC_TIMESTAMP(3)`,
          [row.user_id],
        );
      }
      return jsonError("recovery_code_invalid", 400);
    }

    return jsonOk({ verified: true });
  } catch {
    return jsonError("internal_error", 500);
  }
}
