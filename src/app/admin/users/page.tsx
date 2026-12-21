import { Suspense } from "react";
import { redirect } from "next/navigation";
import { readSession } from "@/lib/server/session";
import { UsersWorkspace } from "./workspace";

export default function AdminUsersPage() {
  return (
    <Suspense
      fallback={<main className="p-10 text-sm text-stone-500">Loading account management…</main>}
    >
      <ProtectedUsers />
    </Suspense>
  );
}

async function ProtectedUsers() {
  const user = await readSession();
  if (!user) redirect("/login");
  if (user.role !== "admin") redirect("/dashboard");
  return <UsersWorkspace displayName={user.displayName} currentUserId={user.id} />;
}
