import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSessionModuleActions, readSession } from "@/lib/server/session";
import { hasModuleAccess } from "@/lib/server/module-access";
import { SundaySchoolStudentsWorkspace } from "./workspace";

export default function SundaySchoolStudentsPage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-screen place-items-center bg-stone-50 text-sm text-stone-500">
          Loading students...
        </main>
      }
    >
      <ProtectedSundaySchoolStudents />
    </Suspense>
  );
}

async function ProtectedSundaySchoolStudents() {
  const user = await readSession();
  if (!user) redirect("/login");
  if (!hasModuleAccess(user.role, user.moduleOverrides, "sunday_school")) redirect("/dashboard");

  return (
    <SundaySchoolStudentsWorkspace
      displayName={user.displayName}
      role={user.role}
      permissions={getSessionModuleActions(user).sunday_school}
    />
  );
}
