import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { z } from "zod";
import { db } from "@/lib/db";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { uppercaseText } from "@/lib/text-format";

interface ShepherdingTypeRow extends RowDataPacket {
  id: number;
  name: string;
}

const createShepherdingTypeSchema = z.object({
  name: z.string().trim().min(1, "Enter a shepherding type.").max(120).transform(uppercaseText),
});

export async function GET() {
  const auth = await requireSession(undefined, "attendance");
  if ("response" in auth) return auth.response;

  try {
    const [rows] = await db.execute<ShepherdingTypeRow[]>(
      "SELECT id, name FROM member_shepherding_types ORDER BY name, id",
    );
    return jsonOk({ shepherdingTypes: rows.map(({ id, name }) => ({ id, name })) });
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function POST(request: Request) {
  const auth = await requireSession(["admin"], "attendance", "create");
  if ("response" in auth) return auth.response;
  const parsed = await parseJson(request, createShepherdingTypeSchema);
  if (!parsed.success) return parsed.response;

  try {
    const [existing] = await db.execute<ShepherdingTypeRow[]>(
      "SELECT id, name FROM member_shepherding_types WHERE name = ? LIMIT 1",
      [parsed.data.name],
    );
    if (existing[0]) return jsonError("shepherding_type_exists", 409);

    const [result] = await db.execute<ResultSetHeader>(
      `INSERT INTO member_shepherding_types (name, created_by_user_id, created_by_name)
       VALUES (?, ?, ?)`,
      [parsed.data.name, auth.user.id, auth.user.displayName],
    );
    return jsonOk({ id: result.insertId, name: parsed.data.name }, 201);
  } catch (cause) {
    if (
      typeof cause === "object" &&
      cause !== null &&
      "code" in cause &&
      cause.code === "ER_DUP_ENTRY"
    ) {
      return jsonError("shepherding_type_exists", 409);
    }
    return jsonError("internal_error", 500);
  }
}
