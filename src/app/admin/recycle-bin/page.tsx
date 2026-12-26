import { Suspense } from "react";
import { redirect } from "next/navigation";
import { readSession } from "@/lib/server/session";
import { RecycleBinWorkspace } from "./workspace";

export default function RecycleBinPage() {
  return (
    <Suspense fallback={<main className="p-10 text-sm text-stone-500">Loading recycle bin…</main>}>
      <ProtectedRecycleBin />
    </Suspense>
  );
}

async function ProtectedRecycleBin() {
  const user = await readSession();
  if (!user) redirect("/login");
  if (user.role !== "admin") redirect("/dashboard");
  return <RecycleBinWorkspace displayName={user.displayName} />;
}
