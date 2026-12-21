import type { Metadata } from "next";
import Link from "next/link";
import { BrandLogo } from "@/app/components/brand-logo";
import { PasswordRecoveryFlow } from "./password-recovery-flow";

export const metadata: Metadata = {
  title: "Password recovery | MBC Management",
  description: "Securely reset your MBC Management password.",
};

export default function ForgotPasswordPage() {
  return (
    <main className="min-h-screen bg-[#f5f7fb] px-4 py-8 sm:grid sm:place-items-center sm:px-6 sm:py-12">
      <div className="mx-auto w-full max-w-[29rem]">
        <Link href="/" className="mb-8 flex w-fit items-center gap-3 sm:mb-10">
          <BrandLogo />
          <span className="text-sm font-semibold text-slate-900">MBC Management</span>
        </Link>
        <PasswordRecoveryFlow />
      </div>
    </main>
  );
}
