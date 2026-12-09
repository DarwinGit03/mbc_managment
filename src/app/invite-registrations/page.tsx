import { Suspense } from "react";
import { redirect } from "next/navigation";
import { readSession } from "@/lib/server/session";
import { InviteRegistrationsWorkspace } from "./workspace";

export default function InviteRegistrationsPage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-screen place-items-center bg-stone-50 text-sm text-stone-500">
          Loading invite registrations...
        </main>
      }
    >
      <ProtectedInviteRegistrations />
    </Suspense>
  );
}

async function ProtectedInviteRegistrations() {
  const user = await readSession();
  if (!user) redirect("/login");
  if (user.role === "member") redirect("/dashboard");

  return <InviteRegistrationsWorkspace displayName={user.displayName} role={user.role} />;
}
