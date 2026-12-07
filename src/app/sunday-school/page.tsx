import { Suspense } from "react";
import { redirect } from "next/navigation";
import { readSession } from "@/lib/server/session";
import { SundaySchoolWorkspace } from "./workspace";

export const instant = false;

export default async function SundaySchoolPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string | string[] }>;
}) {
  const parameters = await searchParams;
  const requestedMonth = Array.isArray(parameters.month) ? parameters.month[0] : parameters.month;
  const initialMonth =
    requestedMonth && /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth) ? requestedMonth : undefined;

  return (
    <Suspense
      fallback={
        <main className="grid min-h-screen place-items-center bg-stone-50 text-sm text-stone-500">
          Loading Sunday School...
        </main>
      }
    >
      <ProtectedSundaySchool initialMonth={initialMonth} />
    </Suspense>
  );
}

async function ProtectedSundaySchool({ initialMonth }: { initialMonth?: string }) {
  const user = await readSession();
  if (!user) redirect("/login");
  if (user.role === "member") redirect("/dashboard");

  return (
    <SundaySchoolWorkspace
      displayName={user.displayName}
      initialMonth={initialMonth}
      role={user.role}
    />
  );
}
