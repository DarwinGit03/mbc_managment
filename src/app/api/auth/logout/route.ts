import { clearSession } from "@/lib/server/session";
import { jsonError, jsonOk } from "@/lib/server/http";

export async function POST() {
  try {
    await clearSession();
    return jsonOk({ success: true });
  } catch {
    return jsonError("internal_error", 500);
  }
}
