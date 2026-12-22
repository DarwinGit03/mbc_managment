import { jsonError, jsonOk } from "@/lib/server/http";
import { importSundaySchoolSpreadsheet } from "@/lib/server/sunday-school-import";
import { requireSession } from "@/lib/server/session";

const MAX_FILE_BYTES = 5 * 1024 * 1024;

export async function POST(request: Request) {
  const auth = await requireSession(["admin", "leader"], "sunday_school", "create");
  if ("response" in auth) return auth.response;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonError("sunday_school_file_unreadable", 400);
  }

  const file = formData.get("file");
  if (!(file instanceof File)) return jsonError("sunday_school_file_required", 400);
  if (!file.size || file.size > MAX_FILE_BYTES) return jsonError("sunday_school_file_size", 400);
  if (!/\.(xlsx|xls|csv)$/i.test(file.name)) return jsonError("sunday_school_file_type", 400);

  const result = await importSundaySchoolSpreadsheet(
    Buffer.from(await file.arrayBuffer()),
    auth.user.id,
    "reject",
  );
  if (!result.ok) return jsonError(result.error, result.status, result.details);
  return jsonOk({ imported: result.imported });
}
