import { requireSession } from "@/lib/server/session";
import { jsonOk } from "@/lib/server/http";

export async function GET() {
  const session = await requireSession();
  if ("response" in session) return session.response;
  return jsonOk({ user: session.user });
}
