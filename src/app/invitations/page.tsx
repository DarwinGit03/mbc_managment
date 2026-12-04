import { Suspense } from "react";
import { redirect } from "next/navigation";
import { readSession } from "@/lib/server/session";
import { InvitationsWorkspace } from "./workspace";

export default function InvitationsPage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-screen place-items-center bg-stone-50 text-sm text-stone-500">
          Loading invitations…
        </main>
      }
    >
      <ProtectedInvitations />
    </Suspense>
  );
}

async function ProtectedInvitations() {
  const user = await readSession();
  if (!user) redirect("/login");
  if (user.role === "member") redirect("/dashboard");
  return <InvitationsWorkspace displayName={user.displayName} role={user.role} />;
}
