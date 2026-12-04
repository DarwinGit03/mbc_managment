import { Suspense } from "react";
import { redirect } from "next/navigation";
import { readSession } from "@/lib/server/session";
import { MemberProfile } from "../[id]/profile";

export default function NewMemberPage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-screen place-items-center bg-stone-50 text-sm text-stone-500">
          Loading form…
        </main>
      }
    >
      <ProtectedNewMember />
    </Suspense>
  );
}

async function ProtectedNewMember() {
  const user = await readSession();
  if (!user) redirect("/login");
  if (user.role === "member") redirect("/dashboard");
  return <MemberProfile />;
}
