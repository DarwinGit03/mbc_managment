import { requireSession } from "@/lib/server/session";
import { jsonOk } from "@/lib/server/http";

// Small protected endpoint that demonstrates a server-side role boundary.
export async function GET() {
  const session = await requireSession(["admin"]);
  if ("response" in session) return session.response;
  return jsonOk({ status: "ok", access: "admin" });
}
