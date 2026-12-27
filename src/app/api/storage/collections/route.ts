import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { storageCollectionSchema } from "@/lib/validation/storage-item";

type CollectionRow = RowDataPacket & {
  id: number;
  collection_type: "folder" | "series" | "sermon_type";
  name: string;
};

export async function GET() {
  const auth = await requireSession(undefined, "storage");
  if ("response" in auth) return auth.response;
  try {
    const [rows] = await db.execute<CollectionRow[]>(
      `SELECT id, collection_type, name
       FROM storage_collections
       ORDER BY collection_type, name`,
    );
    return jsonOk({
      folders: rows
        .filter((row) => row.collection_type === "folder")
        .map(({ id, name }) => ({ id, name })),
      series: rows
        .filter((row) => row.collection_type === "series")
        .map(({ id, name }) => ({ id, name })),
      sermonTypes: rows
        .filter((row) => row.collection_type === "sermon_type")
        .map(({ id, name }) => ({ id, name })),
    });
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function POST(request: Request) {
  const auth = await requireSession(undefined, "storage", "create");
  if ("response" in auth) return auth.response;
  const parsed = await parseJson(request, storageCollectionSchema);
  if (!parsed.success) return parsed.response;
  try {
    const [result] = await db.execute<ResultSetHeader>(
      `INSERT INTO storage_collections (collection_type, name, created_by_user_id)
       VALUES (?, ?, ?)`,
      [parsed.data.collectionType, parsed.data.name, auth.user.id],
    );
    return jsonOk(
      {
        collection: {
          id: result.insertId,
          collectionType: parsed.data.collectionType,
          name: parsed.data.name,
        },
      },
      201,
    );
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ER_DUP_ENTRY"
    ) {
      return jsonError("storage_collection_exists", 409);
    }
    return jsonError("internal_error", 500);
  }
}
