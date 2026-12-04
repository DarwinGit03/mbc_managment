import Link from "next/link";
import { BrandLogo } from "@/app/components/brand-logo";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-6 py-8 sm:px-10">
      <header className="flex items-center justify-between border-b border-stone-200 pb-5">
        <Link href="/" className="flex items-center gap-3" aria-label="MBC home">
          <BrandLogo />
          <span>
            <span className="block text-sm font-semibold tracking-tight text-stone-900">
              MBC Management
            </span>
            <span className="block text-xs text-stone-500">Church workspace</span>
          </span>
        </Link>
        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
          Foundation ready
        </span>
      </header>

      <section className="grid flex-1 content-center gap-12 py-16 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
        <div>
          <p className="mb-5 text-xs font-semibold uppercase tracking-[0.18em] text-emerald-800">
            MBC · Church Management
          </p>
          <h1 className="max-w-2xl text-4xl font-semibold leading-tight tracking-tight text-stone-950 sm:text-6xl">
            A calmer way to care for your church community.
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-stone-600 sm:text-lg">
            Your member, event, and invitation workspace is taking shape. The secure sign-in
            foundation is ready; member management is the next module we will build.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Link
              href="/login"
              className="rounded-lg bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-800"
            >
              Sign in to your workspace
            </Link>
            <Link
              href="/api/health"
              className="rounded-lg border border-stone-300 bg-white px-4 py-2.5 text-sm font-medium text-stone-700 transition hover:bg-stone-50"
            >
              Check database connection
            </Link>
          </div>
        </div>

        <aside className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
          <p className="text-sm font-semibold text-stone-900">Core modules</p>
          <ul className="mt-5 divide-y divide-stone-100">
            {[
              ["01", "Members", "Member records and care details"],
              ["02", "Gatherings", "Events and lifecycle status"],
              ["03", "Invitations", "RSVPs and attendance"],
            ].map(([number, title, description]) => (
              <li className="flex gap-4 py-4 first:pt-0 last:pb-0" key={number}>
                <span className="pt-0.5 font-mono text-xs text-emerald-800">{number}</span>
                <span>
                  <span className="block text-sm font-medium text-stone-900">{title}</span>
                  <span className="mt-1 block text-sm text-stone-500">{description}</span>
                </span>
              </li>
            ))}
          </ul>
        </aside>
      </section>

      <footer className="border-t border-stone-200 pt-5 text-xs text-stone-500">
        Built for thoughtful care, clear records, and secure access.
      </footer>
    </main>
  );
}
