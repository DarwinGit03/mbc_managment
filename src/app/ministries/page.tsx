import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSessionModuleActions, readSession } from "@/lib/server/session";
import { hasModuleAccess } from "@/lib/server/module-access";
import { MinistriesWorkspace } from "./workspace";

export default function MinistriesPage() {
  return (
    <Suspense fallback={<main className="p-10 text-sm text-stone-500">Loading ministries...</main>}>
      <ProtectedMinistries />
    </Suspense>
  );
}

async function ProtectedMinistries() {
  const user = await readSession();
  if (!user) redirect("/login");
  if (!hasModuleAccess(user.role, user.moduleOverrides, "ministries")) redirect("/dashboard");
  return (
    <MinistriesWorkspace
      displayName={user.displayName}
      role={user.role}
      permissions={getSessionModuleActions(user).ministries}
    />
  );
}
