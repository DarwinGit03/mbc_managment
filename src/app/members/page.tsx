import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSessionModuleActions, readSession } from "@/lib/server/session";
import { hasModuleAccess } from "@/lib/server/module-access";
import { MemberWorkspace } from "./workspace";

export default function MembersPage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-screen place-items-center bg-stone-50 text-sm text-stone-500">
          Loading members…
        </main>
      }
    >
      <ProtectedMembers />
    </Suspense>
  );
}

async function ProtectedMembers() {
  const user = await readSession();
  if (!user) redirect("/login");
  if (!hasModuleAccess(user.role, user.moduleOverrides, "members")) redirect("/dashboard");
  return (
    <MemberWorkspace
      displayName={user.displayName}
      role={user.role}
      permissions={getSessionModuleActions(user).members}
    />
  );
}
