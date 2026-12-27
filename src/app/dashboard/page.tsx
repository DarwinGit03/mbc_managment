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
import { getSessionModuleAccess } from "@/lib/server/session";
import type { ModuleKey } from "@/lib/server/module-access";

export const metadata: Metadata = { title: "Dashboard | MBC Management" };
type CountRow = RowDataPacket & { category: string; total: number };
type ModuleIconName =
  | "members"
  | "attendance"
  | "school"
  | "ministries"
  | "gatherings"
  | "invitations"
  | "registration"
  | "prayer"
  | "storage"
  | "accounts";

function ModuleIcon({ name }: { name: ModuleIconName }) {
  const common = {
    className: "size-6",
    fill: "none",
    stroke: "currentColor",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    strokeWidth: 1.7,
    viewBox: "0 0 24 24",
    "aria-hidden": true as const,
  };

  switch (name) {
    case "members":
      return (
        <svg {...common}>
          <path d="M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20" />
          <circle cx="10" cy="7.5" r="3.5" />
          <path d="M16 4.3a3.5 3.5 0 0 1 0 6.8M19 15a3.5 3.5 0 0 1 2 3.2V20" />
        </svg>
      );
    case "attendance":
      return (
        <svg {...common}>
          <rect x="3.5" y="5" width="17" height="16" rx="2" />
          <path d="M7.5 3v4M16.5 3v4M3.5 9h17M8 14l2.2 2.2L16 11" />
        </svg>
      );
    case "school":
      return (
        <svg {...common}>
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 1 4 17.5z" />
          <path d="M4 17.5A2.5 2.5 0 0 1 6.5 15H20M8 7h8M8 10h8" />
        </svg>
      );
    case "ministries":
      return (
        <svg {...common}>
          <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-5h6v5M8 9h.01M12 9h.01M16 9h.01M8 12h.01M12 12h.01M16 12h.01" />
        </svg>
      );
    case "gatherings":
      return (
        <svg {...common}>
          <rect x="3.5" y="5" width="17" height="16" rx="2" />
          <path d="M7.5 3v4M16.5 3v4M3.5 9h17M8 13h2M14 13h2M8 17h2" />
        </svg>
      );
    case "invitations":
      return (
        <svg {...common}>
          <path d="M4 6.5h16v11H4zM4.5 7l7.5 6 7.5-6" />
          <path d="M8 3.5h8" />
        </svg>
      );
    case "registration":
      return (
        <svg {...common}>
          <path d="M8 4H5a2 2 0 0 0-2 2v14h18V6a2 2 0 0 0-2-2h-3" />
          <rect x="8" y="2.5" width="8" height="4" rx="1.5" />
          <path d="M7 11h10M7 15h10" />
        </svg>
      );
    case "prayer":
      return (
        <svg {...common}>
          <path d="M20.8 8.8c0 5-8.8 11-8.8 11s-8.8-6-8.8-11A4.8 4.8 0 0 1 12 6.5a4.8 4.8 0 0 1 8.8 2.3Z" />
          <path d="M12 8v6M9 11h6" />
        </svg>
      );
    case "accounts":
      return (
        <svg {...common}>
          <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />
          <circle cx="12" cy="9" r="2.3" />
          <path d="M7.8 16a4.7 4.7 0 0 1 8.4 0" />
        </svg>
      );
    case "storage":
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M3 9h18m-12 4 5 3-5 3z" />
        </svg>
      );
  }
}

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
          "SELECT status AS category, COUNT(*) AS total FROM members WHERE deleted_at IS NULL GROUP BY status",
        ),
        db.execute<CountRow[]>(
          "SELECT member_group AS category, COUNT(*) AS total FROM members WHERE deleted_at IS NULL AND member_group IS NOT NULL GROUP BY member_group",
        ),
        db.execute<CountRow[]>(
          "SELECT gender AS category, COUNT(*) AS total FROM members WHERE deleted_at IS NULL AND gender IS NOT NULL GROUP BY gender",
        ),
        db.execute<(RowDataPacket & { total: number })[]>(
          "SELECT COUNT(*) AS total FROM ministries WHERE deleted_at IS NULL AND is_active = 1",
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
  const modules: {
    key: ModuleKey;
    title: string;
    icon: ModuleIconName;
    description: string;
    href: string;
    action: string;
  }[] = [
    {
      title: "Members",
      icon: "members",
      description: "Profiles, membership status, and contact details.",
      href: "/members",
      key: "members",
      action: "Open members",
    },
    {
      title: "Attendance",
      icon: "attendance",
      description: "Record weekly attendance and follow up with members.",
      href: "/attendance",
      key: "attendance",
      action: "Open attendance",
    },
    {
      title: "Sunday School",
      icon: "school",
      description: "Enroll students and record or monitor Sunday attendance.",
      href: "/sunday-school",
      key: "sunday_school",
      action: "Open Sunday School",
    },
    {
      title: "Ministries",
      icon: "ministries",
      description: "Maintain ministry teams and their leaders.",
      href: "/ministries",
      key: "ministries",
      action: "Manage ministries",
    },
    {
      title: "Gatherings",
      icon: "gatherings",
      description: "Plan events and keep their details together.",
      href: "/events",
      key: "events",
      action: "Open events",
    },
    {
      title: "Invitations",
      icon: "invitations",
      description: "Invite guests and track event responses.",
      href: "/invitations",
      key: "invitations",
      action: "Open invitations",
    },
    {
      title: "Invite registration",
      icon: "registration",
      description: "Import invitee details from a Google Sheets or Excel template.",
      href: "/invite-registrations",
      key: "invite_registrations",
      action: "Open invite registration",
    },
    {
      title: "Prayer support",
      icon: "prayer",
      description:
        user.role === "member"
          ? "Send a private prayer request."
          : "Review prayer requests and update their status.",
      href: "/prayers",
      key: "prayers",
      action: "Open prayer support",
    },
    {
      title: "Storage",
      icon: "storage",
      description: "Browse Special Number videos and sermon topics.",
      href: "/storage",
      key: "storage",
      action: "Open Storage",
    },
    {
      title: "Accounts",
      icon: "accounts",
      description: "Connect people to logins and manage access roles.",
      href: "/admin/users",
      key: "accounts",
      action: "Manage accounts",
    },
  ];
  const allowedModules = new Set(getSessionModuleAccess(user));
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
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5 xl:hidden">
            {modules
              .filter((module) => allowedModules.has(module.key))
              .map((module) => (
                <Link
                  href={module.href}
                  key={module.title}
                  className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl border border-stone-200 bg-white px-2 py-3 text-center shadow-sm transition hover:border-emerald-300 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
                >
                  <span className="grid size-11 place-items-center rounded-xl bg-emerald-50 text-emerald-900">
                    <ModuleIcon name={module.icon} />
                  </span>
                  <span className="text-xs font-semibold leading-tight text-stone-800 sm:text-sm">
                    {module.title}
                  </span>
                </Link>
              ))}
          </div>
          <div className="hidden gap-3 xl:grid xl:grid-cols-3">
            {modules
              .filter((module) => allowedModules.has(module.key))
              .map((module) => (
                <article
                  className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
                  key={module.title}
                >
                  <div className="flex items-center gap-3">
                    <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-900">
                      <ModuleIcon name={module.icon} />
                    </span>
                    <h3 className="font-semibold">{module.title}</h3>
                  </div>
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
