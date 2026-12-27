import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";

type NameMatchRow = RowDataPacket & {
  id: number;
  first_name: string;
  last_name: string;
  email: string | null;
  birth_date: string | null;
  status: string;
};

export async function GET(request: Request) {
  const auth = await requireSession(undefined, "members");
  if ("response" in auth) return auth.response;

  const params = new URL(request.url).searchParams;
  const firstName = (params.get("firstName") ?? "").trim();
  const lastName = (params.get("lastName") ?? "").trim();
  const email = (params.get("email") ?? "").trim();
  const excludeIdText = params.get("excludeId") ?? "";
  const excludeId = excludeIdText ? Number(excludeIdText) : null;
  if (
    (!email && (!firstName || !lastName)) ||
    firstName.length > 80 ||
    lastName.length > 80 ||
    email.length > 254 ||
    (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
    (excludeIdText && (!/^[1-9]\d*$/.test(excludeIdText) || !Number.isSafeInteger(excludeId)))
  ) {
    return jsonError("invalid_query", 400);
  }

  try {
    const [nameRows] =
      firstName && lastName
        ? await db.execute<NameMatchRow[]>(
            `SELECT id, first_name, last_name, email,
                  DATE_FORMAT(birth_date, '%Y-%m-%d') AS birth_date, status
           FROM members
           WHERE deleted_at IS NULL
             AND LOWER(TRIM(first_name)) = LOWER(?)
             AND LOWER(TRIM(last_name)) = LOWER(?)
             ${excludeId ? "AND id <> ?" : ""}
           ORDER BY updated_at DESC, id DESC
           LIMIT 10`,
            excludeId ? [firstName, lastName, excludeId] : [firstName, lastName],
          )
        : [[] as NameMatchRow[]];
    const [emailRows] = email
      ? await db.execute<NameMatchRow[]>(
          `SELECT id, first_name, last_name, email,
                  DATE_FORMAT(birth_date, '%Y-%m-%d') AS birth_date, status
           FROM members
           WHERE deleted_at IS NULL
             AND LOWER(TRIM(email)) = LOWER(?)
             ${excludeId ? "AND id <> ?" : ""}
           ORDER BY updated_at DESC, id DESC
           LIMIT 10`,
          excludeId ? [email, excludeId] : [email],
        )
      : [[] as NameMatchRow[]];
    const present = (row: NameMatchRow) => ({
      id: row.id,
      firstName: row.first_name,
      lastName: row.last_name,
      email: row.email,
      birthDate: row.birth_date,
      status: row.status,
    });
    return jsonOk({
      nameMatches: nameRows.map(present),
      emailMatches: emailRows.map(present),
    });
  } catch {
    return jsonError("internal_error", 500);
  }
}
