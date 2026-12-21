import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSessionModuleActions, readSession } from "@/lib/server/session";
import { hasModuleAccess } from "@/lib/server/module-access";
import { PrayersWorkspace } from "./workspace";

export default function PrayersPage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-screen place-items-center bg-stone-50 text-sm text-stone-500">
          Loading prayer space…
        </main>
      }
    >
      <ProtectedPrayers />
    </Suspense>
  );
}

async function ProtectedPrayers() {
  const user = await readSession();
  if (!user) redirect("/login");
  if (!hasModuleAccess(user.role, user.moduleOverrides, "prayers")) redirect("/dashboard");
  return (
    <PrayersWorkspace
      displayName={user.displayName}
      role={user.role}
      permissions={getSessionModuleActions(user).prayers}
    />
  );
}
