import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSessionModuleActions, readSession } from "@/lib/server/session";
import { hasModuleAccess } from "@/lib/server/module-access";
import { EventsWorkspace } from "./workspace";

export default function EventsPage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-screen place-items-center bg-stone-50 text-sm text-stone-500">
          Loading events…
        </main>
      }
    >
      <ProtectedEvents />
    </Suspense>
  );
}

async function ProtectedEvents() {
  const user = await readSession();
  if (!user) redirect("/login");
  if (!hasModuleAccess(user.role, user.moduleOverrides, "events")) redirect("/dashboard");
  return (
    <EventsWorkspace
      displayName={user.displayName}
      role={user.role}
      readOnly={
        user.role === "member" || !Object.values(getSessionModuleActions(user).events).some(Boolean)
      }
      permissions={getSessionModuleActions(user).events}
    />
  );
}
