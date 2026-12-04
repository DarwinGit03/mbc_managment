import type { Metadata } from "next";
import Link from "next/link";
import { BrandLogo } from "@/app/components/brand-logo";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Sign in | MBC Management",
};

export default async function LoginPage() {
  return (
    <main className="grid min-h-screen bg-[#faf9f6] lg:grid-cols-[1fr_1fr]">
      <section className="relative hidden overflow-hidden bg-emerald-950 px-12 py-10 text-white lg:flex lg:flex-col lg:justify-between xl:px-20">
        <div className="absolute -right-28 -top-24 size-96 rounded-full border border-white/10" />
        <div className="absolute -right-12 -top-8 size-64 rounded-full border border-white/10" />
        <Link className="relative flex w-fit items-center gap-3" href="/">
          <BrandLogo />
          <span className="text-sm font-semibold tracking-tight">MBC Management</span>
        </Link>
        <div className="relative max-w-lg pb-10">
          <p className="mb-5 text-xs font-semibold uppercase tracking-[0.2em] text-emerald-200">
            Care starts with connection
          </p>
          <h1 className="text-4xl font-semibold leading-tight tracking-tight xl:text-5xl">
            A thoughtful home for your church community.
          </h1>
          <p className="mt-5 max-w-md text-base leading-7 text-emerald-100/75">
            Keep people, gatherings, and the moments that bring everyone together in one welcoming
            place.
          </p>
          <div className="mt-9 flex items-center gap-3 text-xs text-emerald-100/70">
            <span className="size-2 rounded-full bg-emerald-300" />
            Secure church workspace
          </div>
        </div>
        <p className="relative text-xs text-emerald-100/50">
          Built for thoughtful care and clear records.
        </p>
      </section>

      <section className="flex items-center justify-center px-6 py-12 sm:px-10">
        <div className="w-full max-w-md">
          <Link className="mb-12 flex w-fit items-center gap-3 lg:hidden" href="/">
            <BrandLogo />
            <span className="text-sm font-semibold text-stone-900">MBC Management</span>
          </Link>
          <div className="mb-8">
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-emerald-800">
              Welcome back
            </p>
            <h2 className="text-3xl font-semibold tracking-tight text-stone-950">
              Sign in to your workspace
            </h2>
            <p className="mt-3 text-sm leading-6 text-stone-600">
              Use the account provided by your church administrator.
            </p>
          </div>

          <LoginForm />

          <p className="mt-8 text-center text-sm text-stone-500">
            Need access? Contact your church administrator.
          </p>
        </div>
      </section>
    </main>
  );
}
