import bcrypt from "bcryptjs";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { clearSession } from "@/lib/server/session";
import { enforceRateLimit, rateLimitIdentifier } from "@/lib/server/rate-limit";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { passwordRecoveryResetSchema } from "@/lib/validation/password-recovery";

interface ResetUserRow extends RowDataPacket {
  id: number;
}

interface ResetCodeRow extends RowDataPacket {
  code_hash: string;
  attempt_count: number;
}

const DUMMY_CODE_HASH = bcrypt.hash("recovery-code-timing-protection", 12);

export async function POST(request: Request) {
  const ipLimit = await enforceRateLimit({
    scope: "password-recovery-reset-ip",
    identifier: rateLimitIdentifier(request),
    limit: 10,
    windowMs: 15 * 60 * 1000,
  });
  if (ipLimit) return ipLimit;

  const parsed = await parseJson(request, passwordRecoveryResetSchema);
  if (!parsed.success) return parsed.response;
  const email = parsed.data.email.toLowerCase();

  const accountLimit = await enforceRateLimit({
    scope: "password-recovery-reset-email",
    identifier: email,
    limit: 10,
    windowMs: 60 * 60 * 1000,
  });
  if (accountLimit) return accountLimit;

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [users] = await connection.execute<ResetUserRow[]>(
      `SELECT users.id
       FROM users
       INNER JOIN access_roles AS access_role
         ON access_role.id = users.access_role_id AND access_role.is_active = 1
       WHERE LOWER(users.email) = ? AND users.is_active = 1
       LIMIT 1
       FOR UPDATE`,
      [email],
    );
    const user = users[0];
    let codes: ResetCodeRow[] = [];
    if (user) {
      const [rows] = await connection.execute<ResetCodeRow[]>(
        `SELECT code_hash, attempt_count
           FROM password_reset_codes
           WHERE user_id = ?
             AND expires_at > UTC_TIMESTAMP(3)
             AND attempt_count < 5
           LIMIT 1
           FOR UPDATE`,
        [user.id],
      );
      codes = rows;
    }
    const code = codes[0];
    const matches = await bcrypt.compare(
      parsed.data.code,
      code?.code_hash ?? (await DUMMY_CODE_HASH),
    );

    if (!user || !code || !matches) {
      if (user && code) {
        await connection.execute(
          `UPDATE password_reset_codes
           SET attempt_count = attempt_count + 1
           WHERE user_id = ? AND attempt_count < 5 AND expires_at > UTC_TIMESTAMP(3)`,
          [user.id],
        );
      }
      await connection.commit();
      return jsonError("recovery_code_invalid", 400);
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    await connection.execute<ResultSetHeader>("UPDATE users SET password_hash = ? WHERE id = ?", [
      passwordHash,
      user.id,
    ]);
    await connection.execute("DELETE FROM sessions WHERE user_id = ?", [user.id]);
    await connection.execute("DELETE FROM password_reset_codes WHERE user_id = ?", [user.id]);
    await connection.commit();
  } catch {
    await connection.rollback();
    return jsonError("internal_error", 500);
  } finally {
    connection.release();
  }

  try {
    await clearSession();
  } catch {
    // The database has already revoked every session; cookie cleanup is best effort.
  }
  return jsonOk({ message: "Your password has been changed. Sign in with your new password." });
}
