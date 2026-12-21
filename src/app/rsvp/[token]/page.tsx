import { Suspense } from "react";
import { GuestRsvp } from "./guest-rsvp";

export default function GuestRsvpPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-screen place-items-center bg-[#faf9f6] px-5 py-12">
          <section className="w-full max-w-xl rounded-3xl border border-stone-200 bg-white p-7 shadow-sm sm:p-10">
            <h1 className="text-2xl font-semibold">Loading invitation...</h1>
          </section>
        </main>
      }
    >
      <GuestRsvpContent params={params} />
    </Suspense>
  );
}

async function GuestRsvpContent({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <GuestRsvp token={token} />;
}
