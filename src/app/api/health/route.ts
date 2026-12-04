import { db } from "@/lib/db";

export async function GET() {
  try {
    await db.query("SELECT 1");
    return Response.json({ status: "ok", database: "connected" });
  } catch {
    // Keep connection details and credentials out of public health responses.
    return Response.json({ status: "error", database: "unavailable" }, { status: 503 });
  }
}
