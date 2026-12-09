import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { ROLES, type Role } from "@/lib/domain";
import { jsonError } from "@/lib/server/http";

export const SESSION_COOKIE = "chms_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

export interface SessionUser {
  id: number;
  email: string | null;
  displayName: string;
  role: Role;
}

interface SessionUserRow extends RowDataPacket {
  id: number;
  email: string | null;
  display_name: string;
  role: string;
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function issueSession(userId: number): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(token);

  await db.execute(
    `INSERT INTO sessions (user_id, token_hash, expires_at)
     VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL ${SESSION_MAX_AGE_SECONDS} SECOND))`,
    [userId, tokenHash],
  );

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;

  try {
    if (token && /^[A-Za-z0-9_-]{43}$/.test(token)) {
      await db.execute("DELETE FROM sessions WHERE token_hash = ?", [hashSessionToken(token)]);
    }
  } finally {
    cookieStore.set(SESSION_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
  }
}

export async function readSession(): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;

  const [rows] = await db.execute<SessionUserRow[]>(
    `SELECT u.id, u.email, u.display_name, u.role
     FROM sessions AS s
     INNER JOIN users AS u ON u.id = s.user_id
     WHERE s.token_hash = ?
       AND s.expires_at > UTC_TIMESTAMP(3)
       AND u.is_active = 1
     LIMIT 1`,
    [hashSessionToken(token)],
  );

  const user = rows[0];
  if (!user || !ROLES.includes(user.role as Role)) return null;

  return {
    id: user.id,
    email: user.email,
    displayName: user.display_name,
    role: user.role as Role,
  };
}

export async function requireSession(
  allowedRoles?: readonly Role[],
): Promise<{ user: SessionUser } | { response: Response }> {
  try {
    const user = await readSession();
    if (!user) return { response: jsonError("unauthorized", 401) };
    if (allowedRoles && !allowedRoles.includes(user.role)) {
      return { response: jsonError("forbidden", 403) };
    }
    return { user };
  } catch {
    return { response: jsonError("internal_error", 500) };
  }
}
