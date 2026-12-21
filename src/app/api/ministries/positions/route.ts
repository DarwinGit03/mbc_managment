import type { ResultSetHeader } from "mysql2";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/server/session";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";

const schema = z.object({ name: z.string().trim().min(2).max(120) });
const updateSchema = z.object({
  id: z.number().int().positive(),
  isActive: z.boolean(),
});

export async function POST(request: Request) {
  const auth = await requireSession(["admin", "leader"], "ministries", "create");
  if ("response" in auth) return auth.response;
  const parsed = await parseJson(request, schema);
  if (!parsed.success) return parsed.response;
  try {
    const [result] = await db.execute<ResultSetHeader>(
      "INSERT INTO church_positions (name) VALUES (?)",
      [parsed.data.name],
    );
    return jsonOk(
      { position: { id: result.insertId, name: parsed.data.name, isActive: true } },
      201,
    );
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ER_DUP_ENTRY"
    )
      return jsonError("position_name_exists", 409);
    return jsonError("internal_error", 500);
  }
}

export async function PATCH(request: Request) {
  const auth = await requireSession(["admin"], "ministries", "delete");
  if ("response" in auth) return auth.response;
  const parsed = await parseJson(request, updateSchema);
  if (!parsed.success) return parsed.response;

  try {
    const [result] = await db.execute<ResultSetHeader>(
      "UPDATE church_positions SET is_active = ? WHERE id = ?",
      [parsed.data.isActive ? 1 : 0, parsed.data.id],
    );
    if (!result.affectedRows) return jsonError("not_found", 404);
    return jsonOk({ saved: true });
  } catch {
    return jsonError("internal_error", 500);
  }
}
