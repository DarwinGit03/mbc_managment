import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { z } from "zod";
import { db } from "@/lib/db";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { uppercaseText } from "@/lib/text-format";

interface CenterRow extends RowDataPacket {
  id: number;
  name: string;
}

const centerSchema = z.object({
  name: z.string().trim().min(2).max(120).transform(uppercaseText),
});

export async function POST(request: Request) {
  const auth = await requireSession(["admin", "leader"], "sunday_school", "create");
  if ("response" in auth) return auth.response;
  const parsed = await parseJson(request, centerSchema);
  if (!parsed.success) return parsed.response;

  try {
    const normalizedName = uppercaseText(parsed.data.name).trim().replace(/\s+/g, " ");
    const [existing] = await db.execute<CenterRow[]>("SELECT id, name FROM sunday_school_centers");
    if (
      existing.some(
        (center) => uppercaseText(center.name).trim().replace(/\s+/g, " ") === normalizedName,
      )
    ) {
      return jsonError("sunday_school_center_exists", 409);
    }

    const [result] = await db.execute<ResultSetHeader>(
      "INSERT INTO sunday_school_centers (name, created_by_user_id) VALUES (?, ?)",
      [normalizedName, auth.user.id],
    );

    return jsonOk({ center: { id: result.insertId, name: normalizedName } }, 201);
  } catch {
    return jsonError("internal_error", 500);
  }
}
