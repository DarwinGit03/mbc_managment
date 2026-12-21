import { Suspense } from "react";
import { redirect } from "next/navigation";
import { readSession } from "@/lib/server/session";
import { RolesWorkspace } from "./workspace";

export default function AdminRolesPage() {
  return (
    <Suspense fallback={<main className="p-10 text-sm text-stone-500">Loading roles...</main>}>
      <ProtectedRoles />
    </Suspense>
  );
}

async function ProtectedRoles() {
  const user = await readSession();
  if (!user) redirect("/login");
  if (user.role !== "admin") redirect("/dashboard");
  return <RolesWorkspace displayName={user.displayName} />;
}
