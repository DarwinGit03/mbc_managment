import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSessionModuleActions, readSession } from "@/lib/server/session";
import { hasModuleAccess } from "@/lib/server/module-access";
import { AttendanceWorkspace } from "./workspace";

export default function AttendancePage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-screen place-items-center bg-stone-50 text-sm text-stone-500">
          Loading attendance...
        </main>
      }
    >
      <ProtectedAttendance />
    </Suspense>
  );
}

async function ProtectedAttendance() {
  const user = await readSession();
  if (!user) redirect("/login");
  if (!hasModuleAccess(user.role, user.moduleOverrides, "attendance")) redirect("/dashboard");
  return (
    <AttendanceWorkspace
      displayName={user.displayName}
      role={user.role}
      permissions={getSessionModuleActions(user).attendance}
    />
  );
}
