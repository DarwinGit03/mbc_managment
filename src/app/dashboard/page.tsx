import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { BrandLogo } from "@/app/components/brand-logo";
import { redirect } from "next/navigation";
import type { RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { readSession } from "@/lib/server/session";
import { LogoutButton } from "./logout-button";
import { DashboardOverviewButton, type OverviewStats } from "./dashboard-overview";

export const metadata: Metadata = { title: "Dashboard | MBC Management" };
type CountRow = RowDataPacket & { category: string; total: number };

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-screen place-items-center bg-[#faf9f6] px-6">
          <p className="text-sm text-stone-500">Loading your dashboard...</p>
        </main>
      }
    >
      <SignedInDashboard />
    </Suspense>
  );
}

async function SignedInDashboard() {
  const user = await readSession();
  if (!user) redirect("/login");
  let stats: OverviewStats = { statuses: {}, ageGroups: {}, genders: {}, activeMinistries: 0 };
  if (user.role !== "member") {
    try {
      const [[statuses], [ageGroups], [genders], [ministries]] = await Promise.all([
        db.execute<CountRow[]>(
          "SELECT status AS category, COUNT(*) AS total FROM members GROUP BY status",
        ),
        db.execute<CountRow[]>(
          "SELECT member_group AS category, COUNT(*) AS total FROM members WHERE member_group IS NOT NULL GROUP BY member_group",
        ),
        db.execute<CountRow[]>(
          "SELECT gender AS category, COUNT(*) AS total FROM members WHERE gender IS NOT NULL GROUP BY gender",
        ),
        db.execute<(RowDataPacket & { total: number })[]>(
          "SELECT COUNT(*) AS total FROM ministries WHERE is_active = 1",
        ),
      ]);
      stats = {
        statuses: Object.fromEntries(statuses.map((row) => [row.category, Number(row.total)])),
        ageGroups: Object.fromEntries(ageGroups.map((row) => [row.category, Number(row.total)])),
        genders: Object.fromEntries(genders.map((row) => [row.category, Number(row.total)])),
        activeMinistries: Number(ministries[0]?.total ?? 0),
      };
    } catch {
      stats = {
        ...stats,
        error:
          "Dashboard totals could not load. Check that database Phases 15 and 17 have been applied.",
      };
    }
  }
  const modules = [
    {
      title: "Members",
      description: "Profiles, membership status, and contact details.",
      href: "/members",
      roles: ["admin", "leader"],
      action: "Open members",
    },
    {
      title: "Attendance",
      description: "Record weekly attendance and follow up with members.",
      href: "/attendance",
      roles: ["admin", "leader"],
      action: "Open attendance",
    },
    {
      title: "Sunday School",
      description: "Enroll students and record or monitor Sunday attendance.",
      href: "/sunday-school",
      roles: ["admin", "leader"],
      action: "Open Sunday School",
    },
    {
      title: "Ministries",
      description: "Maintain ministry teams and their leaders.",
      href: "/ministries",
      roles: ["admin", "leader"],
      action: "Manage ministries",
    },
    {
      title: "Gatherings",
      description: "Plan events and keep their details together.",
      href: "/events",
      roles: ["admin", "leader", "member"],
      action: "Open events",
    },
    {
      title: "Invitations",
      description: "Invite guests and track event responses.",
      href: "/invitations",
      roles: ["admin", "leader"],
      action: "Open invitations",
    },
    {
      title: "Invite registration",
      description: "Import invitee details from a Google Sheets or Excel template.",
      href: "/invite-registrations",
      roles: ["admin", "leader"],
      action: "Open invite registration",
    },
    {
      title: "Prayer support",
      description:
        user.role === "member"
          ? "Send a private prayer request."
          : "Review prayer requests and update their status.",
      href: "/prayers",
      roles: ["admin", "leader", "member"],
      action: "Open prayer support",
    },
    ...(user.role === "admin"
      ? [
          {
            title: "Accounts",
            description: "Connect people to logins and manage access roles.",
            href: "/admin/users",
            roles: ["admin"],
            action: "Manage accounts",
          },
        ]
      : []),
  ];
  return (
    <main className="min-h-screen bg-[#faf9f6] text-stone-900">
      <header className="sticky top-0 z-40 border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8">
          <Link className="flex items-center gap-3" href="/">
            <BrandLogo />
            <span>
              <span className="block text-sm font-semibold">MBC Management</span>
              <span className="block text-xs text-stone-500">Church workspace</span>
            </span>
          </Link>
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium">{user.displayName}</p>
              <p className="text-xs capitalize text-stone-500">{user.role}</p>
            </div>
            {user.role !== "member" && <DashboardOverviewButton stats={stats} />}
            <LogoutButton />
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-10">
        <section className="overflow-hidden rounded-3xl bg-emerald-950 px-6 py-8 text-white sm:px-9 sm:py-10">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-200">
            Your church workspace
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
            Welcome, {user.displayName.split(" ")[0]}.
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-emerald-100/75">
            {user.role === "member"
              ? "See what is happening in the church and share a prayer request."
              : "Choose a module to care for members, record attendance, and coordinate ministry teams."}
          </p>
        </section>
        <section className="mt-8">
          <div className="mb-4">
            <h2 className="text-lg font-semibold">Modules</h2>
            <p className="mt-1 text-sm text-stone-500">Tools available to your account.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {modules
              .filter((module) => module.roles.includes(user.role))
              .map((module) => (
                <article
                  className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
                  key={module.title}
                >
                  <h3 className="font-semibold">{module.title}</h3>
                  <p className="mt-2 min-h-10 text-sm leading-5 text-stone-500">
                    {module.description}
                  </p>
                  <Link
                    href={module.href}
                    className="mt-4 inline-flex text-sm font-semibold text-emerald-800 hover:underline"
                  >
                    {module.action} →
                  </Link>
                </article>
              ))}
          </div>
        </section>
        <p className="mt-8 border-t border-stone-200 pt-4 text-xs text-stone-500">
          Signed in as {user.email ?? user.displayName}. Access is checked on each protected
          request.
        </p>
      </div>
    </main>
  );
}
