import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSessionModuleActions, readSession } from "@/lib/server/session";
import { hasModuleAccess } from "@/lib/server/module-access";
import { MemberProfile } from "./profile";

export default function MemberProfilePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-screen place-items-center bg-stone-50 text-sm text-stone-500">
          Loading profile…
        </main>
      }
    >
      <ProtectedMemberProfile params={params} />
    </Suspense>
  );
}

async function ProtectedMemberProfile({ params }: { params: Promise<{ id: string }> }) {
  const user = await readSession();
  if (!user) redirect("/login");
  if (!hasModuleAccess(user.role, user.moduleOverrides, "members")) redirect("/dashboard");

  const { id } = await params;
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
    redirect("/members");
  }

  return <MemberProfile id={Number(id)} readOnly={!getSessionModuleActions(user).members.update} />;
}
