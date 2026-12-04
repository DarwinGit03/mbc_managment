import { Suspense } from "react";
import { redirect } from "next/navigation";
import { readSession } from "@/lib/server/session";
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
  if (user.role === "member") redirect("/dashboard");
  return <AttendanceWorkspace displayName={user.displayName} role={user.role} />;
}
