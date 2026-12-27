import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSessionModuleActions, readSession } from "@/lib/server/session";
import { hasModuleAccess } from "@/lib/server/module-access";
import { StorageWorkspace } from "./workspace";

export default function StoragePage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-screen place-items-center bg-stone-50 text-sm text-stone-500">
          Loading Storage...
        </main>
      }
    >
      <ProtectedStorage />
    </Suspense>
  );
}

async function ProtectedStorage() {
  const user = await readSession();
  if (!user) redirect("/login");
  if (!hasModuleAccess(user.role, user.moduleOverrides, "storage")) redirect("/dashboard");

  return (
    <StorageWorkspace
      displayName={user.displayName}
      permissions={getSessionModuleActions(user).storage}
    />
  );
}
