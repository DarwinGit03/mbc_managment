"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BrandLogo } from "@/app/components/brand-logo";
import { FeedbackToast } from "@/app/components/feedback";
import { LogoutButton } from "@/app/dashboard/logout-button";
import { apiErrorMessage } from "@/lib/client/api-error";
import type { Role } from "@/lib/domain";
import type { ModuleActionAccess } from "@/lib/server/module-access";
import { Pagination, TABLE_PAGE_SIZE } from "@/app/components/pagination";

type Center = { id: number; name: string };
type Student = {
  id: number;
  firstName: string;
  lastName: string;
  centerId: number;
  centerName: string;
  isActive: boolean;
};
type WeekRecord = {
  service_date: string;
  status: "draft" | "finalized" | null;
};
type WeekState = { status: "draft" | "finalized" | null; presentIds: number[] };

const inputClass =
  "min-h-11 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm text-stone-900 outline-none placeholder:text-stone-400";

function monthToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")?.value ?? "2026"}-${parts.find((part) => part.type === "month")?.value ?? "01"}`;
}

function sundaysInMonth(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, monthNumber - 1, 1, 12));
  while (date.getUTCDay() !== 0) date.setUTCDate(date.getUTCDate() + 1);
  const sundays: string[] = [];
  while (date.getUTCMonth() === monthNumber - 1) {
    sundays.push(date.toISOString().slice(0, 10));
    date.setUTCDate(date.getUTCDate() + 7);
  }
  return sundays;
}

function dateLabel(date: string, options: Intl.DateTimeFormatOptions = {}) {
  return new Intl.DateTimeFormat("en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    ...options,
  }).format(new Date(`${date}T12:00:00+08:00`));
}

function studentName(student: Student) {
  return `${student.firstName} ${student.lastName}`;
}

function todayInManila() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function sameIds(first: number[], second: number[]) {
  if (first.length !== second.length) return false;
  const ids = new Set(first);
  return second.every((id) => ids.has(id));
}

function attendanceStorageKey(month: string) {
  return `sunday-school-attendance:${month}`;
}

function readLocalAttendance(month: string): Record<string, number[]> {
  try {
    const saved = window.localStorage.getItem(attendanceStorageKey(month));
    if (!saved) return {};
    const parsed: unknown = JSON.parse(saved);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as Record<string, number[]>;
  } catch {
    return {};
  }
}

function writeLocalAttendance(month: string, attendance: Record<string, number[]>) {
  try {
    if (Object.keys(attendance).length === 0) {
      window.localStorage.removeItem(attendanceStorageKey(month));
    } else {
      window.localStorage.setItem(attendanceStorageKey(month), JSON.stringify(attendance));
    }
  } catch {
    // Keep attendance usable when browser storage is unavailable or full.
  }
}

export function SundaySchoolWorkspace({
  displayName,
  initialMonth,
  role,
  permissions,
}: {
  displayName: string;
  initialMonth?: string;
  role: Role;
  permissions: ModuleActionAccess;
}) {
  const [month, setMonth] = useState(initialMonth ?? monthToday);
  const [centers, setCenters] = useState<Center[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [weekStates, setWeekStates] = useState<Record<string, WeekState>>({});
  const [selected, setSelected] = useState<Record<string, Set<number>>>({});
  const [tab, setTab] = useState<"present" | "monitoring">("present");
  const [mobileWeekDate, setMobileWeekDate] = useState("");
  const [showCenterSummary, setShowCenterSummary] = useState(false);
  const [query, setQuery] = useState("");
  const [centerFilter, setCenterFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [savingDate, setSavingDate] = useState("");
  const [pendingDrafts, setPendingDrafts] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const draftTimers = useRef<Record<string, number>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [directoryResponse, attendanceResponse] = await Promise.all([
        fetch("/api/sunday-school", { cache: "no-store" }),
        fetch(`/api/sunday-school/attendance?month=${month}`, { cache: "no-store" }),
      ]);
      const [directory, attendance] = await Promise.all([
        directoryResponse.json(),
        attendanceResponse.json(),
      ]);
      if (!directoryResponse.ok)
        throw new Error(apiErrorMessage(directory, "Could not load Sunday School students."));
      if (!attendanceResponse.ok)
        throw new Error(apiErrorMessage(attendance, "Could not load Sunday attendance."));

      setCenters(directory.centers as Center[]);
      setStudents(directory.students as Student[]);
      const nextStates: Record<string, WeekState> = {};
      for (const week of attendance.weeks as WeekRecord[]) {
        nextStates[week.service_date] = {
          status: week.status,
          presentIds: attendance.presentByDate[week.service_date] ?? [],
        };
      }
      setWeekStates(nextStates);
      const localAttendance = readLocalAttendance(month);
      const nextSelected: Record<string, Set<number>> = Object.fromEntries(
        Object.entries(nextStates).map(([date, state]) => [date, new Set(state.presentIds)]),
      );
      for (const [date, ids] of Object.entries(localAttendance)) {
        const serverIds = nextStates[date]?.presentIds ?? [];
        if (sameIds(ids, serverIds)) {
          delete localAttendance[date];
          continue;
        }
        nextSelected[date] = new Set(ids);
      }
      writeLocalAttendance(month, localAttendance);
      setSelected(nextSelected);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load Sunday School data.");
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    // Keep the client screen synchronized with selected month and students.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const timers = draftTimers.current;

    return () => {
      Object.values(timers).forEach((timer) => window.clearTimeout(timer));
    };
  }, []);

  const activeStudents = useMemo(() => students.filter((student) => student.isActive), [students]);
  const visibleStudents = useMemo(
    () =>
      activeStudents.filter((student) => {
        const matchesQuery = `${student.firstName} ${student.lastName} ${student.centerName}`
          .toLowerCase()
          .includes(query.toLowerCase());
        return (
          matchesQuery && (centerFilter === "all" || String(student.centerId) === centerFilter)
        );
      }),
    [activeStudents, centerFilter, query],
  );
  const visibleCenterCount = new Set(visibleStudents.map((student) => student.centerId)).size;
  const sundays = useMemo(() => sundaysInMonth(month), [month]);
  const activeMobileWeek = sundays.includes(mobileWeekDate) ? mobileWeekDate : (sundays[0] ?? "");
  const today = todayInManila();
  const finalizedSundays = sundays.filter((date) => weekStates[date]?.status === "finalized");
  const canSaveRollCall = centerFilter === "all" && query.trim() === "";

  function hasUnsavedChanges(date: string) {
    const saved = weekStates[date];
    const selectedIds = [...(selected[date] ?? new Set<number>())];
    if (!saved) return readLocalAttendance(month)[date] !== undefined;
    return !sameIds(selectedIds, saved.presentIds);
  }

  const monitoring = useMemo(
    () =>
      visibleStudents
        .map((student) => {
          const attended = finalizedSundays.filter((date) =>
            weekStates[date]?.presentIds.includes(student.id),
          ).length;
          const total = finalizedSundays.length;
          return {
            student,
            attended,
            total,
            percentage: total ? Math.round((attended / total) * 100) : null,
          };
        })
        .sort((a, b) => {
          if (a.percentage === null) return b.percentage === null ? 0 : 1;
          if (b.percentage === null) return -1;
          return (
            b.percentage - a.percentage ||
            studentName(a.student).localeCompare(studentName(b.student))
          );
        }),
    [finalizedSundays, visibleStudents, weekStates],
  );
  const pageCount = Math.max(
    1,
    Math.ceil((tab === "present" ? visibleStudents.length : monitoring.length) / TABLE_PAGE_SIZE),
  );
  const currentPage = Math.min(page, pageCount);
  const pageStudents = visibleStudents.slice(
    (currentPage - 1) * TABLE_PAGE_SIZE,
    currentPage * TABLE_PAGE_SIZE,
  );
  const pageMonitoring = monitoring.slice(
    (currentPage - 1) * TABLE_PAGE_SIZE,
    currentPage * TABLE_PAGE_SIZE,
  );

  async function saveAttendance(date: string, finalize: boolean, presentIds?: number[]) {
    if (draftTimers.current[date]) {
      window.clearTimeout(draftTimers.current[date]);
      delete draftTimers.current[date];
    }
    setSavingDate(date);
    setError("");
    const ids = presentIds ?? [...(selected[date] ?? new Set<number>())];
    try {
      const response = await fetch("/api/sunday-school/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceDate: date,
          presentStudentIds: ids,
          finalize,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not save Sunday attendance."));
      setWeekStates((current) => ({
        ...current,
        [date]: { status: finalize ? "finalized" : "draft", presentIds: ids },
      }));
      const localAttendance = readLocalAttendance(month);
      if (localAttendance[date] && sameIds(localAttendance[date], ids)) {
        delete localAttendance[date];
        writeLocalAttendance(month, localAttendance);
      }
      if (finalize) {
        setNotice(`Attendance for ${dateLabel(date, { year: "numeric" })} finalized.`);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save Sunday attendance.");
    } finally {
      setSavingDate("");
      setPendingDrafts((current) => ({ ...current, [date]: false }));
    }
  }

  function setPresent(date: string, studentId: number, checked: boolean) {
    const ids = new Set(selected[date] ?? []);
    if (checked) ids.add(studentId);
    else ids.delete(studentId);
    setSelected((current) => ({ ...current, [date]: ids }));

    const localAttendance = readLocalAttendance(month);
    localAttendance[date] = [...ids];
    writeLocalAttendance(month, localAttendance);

    if (weekStates[date]?.status === "finalized") return;

    if (draftTimers.current[date]) window.clearTimeout(draftTimers.current[date]);
    setPendingDrafts((current) => ({ ...current, [date]: true }));
    const changedIds = [...ids];
    draftTimers.current[date] = window.setTimeout(() => {
      delete draftTimers.current[date];
      void saveAttendance(date, false, changedIds);
    }, 500);
  }

  function finalizeWeek(date: string) {
    void saveAttendance(date, true);
  }

  const centerSummary = centers.map((center) => {
    const members = activeStudents.filter((student) => student.centerId === center.id);
    return {
      center,
      studentCount: members.length,
      weeks: sundays.map((date) => {
        const state = weekStates[date];
        const presentCount =
          state?.status === "finalized"
            ? members.filter((student) => state.presentIds.includes(student.id)).length
            : null;
        return { date, presentCount };
      }),
    };
  });
  const overallCenterSummary = {
    activeStudentCount: centerSummary.reduce((total, center) => total + center.studentCount, 0),
    centerCount: centers.length,
    weeks: sundays.map((date) => {
      const state = weekStates[date];
      const presentCount =
        state?.status === "finalized"
          ? activeStudents.filter((student) => state.presentIds.includes(student.id)).length
          : null;
      return { date, presentCount };
    }),
  };

  return (
    <main className="min-h-screen bg-[#faf9f6] text-stone-900">
      <header className="sticky top-0 z-40 border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8">
          <Link className="flex items-center gap-3" href="/dashboard">
            <BrandLogo />
            <span>
              <span className="block text-sm font-semibold">MBC Management</span>
              <span className="block text-xs text-stone-500">Sunday School</span>
            </span>
          </Link>
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium">{displayName}</p>
              <p className="text-xs capitalize text-stone-500">{role}</p>
            </div>
            <LogoutButton />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[90rem] px-4 py-7 sm:px-7 lg:px-9">
        <Link href="/dashboard" className="text-sm font-medium text-emerald-800 hover:underline">
          ← Back to workspace
        </Link>
        <div className="mt-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-800">
              Children&apos;s ministry
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              Sunday School attendance
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-500">
              Choose a month to see every Sunday side by side. Save each week separately.
            </p>
          </div>
          <nav aria-label="Sunday School views" className="flex flex-wrap gap-2">
            <button
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${tab === "present" ? "bg-emerald-900 text-white" : "border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"}`}
              onClick={() => setTab("present")}
              type="button"
            >
              <svg
                aria-hidden="true"
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path d="M5 12.5 9.5 17 19 7.5" />
              </svg>
              Present
            </button>
            <button
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${tab === "monitoring" ? "bg-emerald-900 text-white" : "border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"}`}
              onClick={() => setTab("monitoring")}
              type="button"
            >
              <svg
                aria-hidden="true"
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <path d="M3 3v5h5m4-1v5l3 2" />
              </svg>
              Monitoring
            </button>
            <Link
              className="inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-900 transition hover:bg-emerald-50"
              href="/sunday-school/students"
            >
              <svg
                aria-hidden="true"
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m12-13a4 4 0 0 1 0 8m4 5v-2a4 4 0 0 0-3-3.9" />
                <circle cx="10" cy="7" r="4" />
              </svg>
              Enrollment &amp; students
            </Link>
          </nav>
        </div>

        {error && (
          <p
            role="alert"
            className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
          >
            {error}
          </p>
        )}

        <section className="mt-6 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-6">
          <div className="grid gap-4 lg:grid-cols-[minmax(14rem,20rem)_1fr] lg:items-end">
            <label className="block text-sm font-medium">
              Attendance month
              <input
                aria-label="Attendance month"
                className={`${inputClass} mt-2`}
                onChange={(event) => {
                  const nextMonth = event.target.value;
                  setMonth(nextMonth);
                  const url = new URL(window.location.href);
                  url.searchParams.set("month", nextMonth);
                  window.history.replaceState(null, "", url);
                }}
                type="month"
                value={month}
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-medium">
                Search students
                <input
                  className={`${inputClass} mt-2`}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setPage(1);
                  }}
                  placeholder="Student or center..."
                  value={query}
                />
              </label>
              <label className="block text-sm font-medium">
                Center
                <select
                  className={`${inputClass} mt-2`}
                  onChange={(event) => {
                    setCenterFilter(event.target.value);
                    setPage(1);
                  }}
                  value={centerFilter}
                >
                  <option value="all">All centers</option>
                  {centers.map((center) => (
                    <option key={center.id} value={center.id}>
                      {center.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
          {tab === "present" && !canSaveRollCall && (
            <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
              Clear the search and choose All centers before saving a roll call. This makes sure
              hidden students are not accidentally marked absent.
            </p>
          )}

          {tab === "present" ? (
            <div className="mt-7">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">Monthly student checklist</h2>
                  <p className="mt-1 max-w-3xl text-sm text-stone-500">
                    Checked means present. Unchecked means absent after you finalize the week. New
                    checklists save as drafts automatically, so you can return and finish them
                    later.
                  </p>
                </div>
                <button
                  className="min-h-10 rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-50"
                  onClick={() => setShowCenterSummary(true)}
                  type="button"
                >
                  Center summary
                </button>
              </div>

              {showCenterSummary && (
                <div
                  aria-labelledby="center-summary-title"
                  aria-modal="true"
                  className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4"
                  onClick={(event) => {
                    if (event.target === event.currentTarget) setShowCenterSummary(false);
                  }}
                  role="dialog"
                >
                  <section className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl sm:p-6">
                    <div className="mb-5">
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <h3 id="center-summary-title" className="text-sm font-semibold">
                          Center summary
                        </h3>
                        <button
                          aria-label="Close center summary"
                          className="min-h-9 rounded-lg border border-stone-200 px-3 text-sm text-stone-700"
                          onClick={() => setShowCenterSummary(false)}
                          type="button"
                        >
                          Close
                        </button>
                      </div>
                      {centers.length ? (
                        <>
                          <article className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div>
                                <h4 className="font-semibold">All centers combined</h4>
                                <p className="mt-1 text-xs text-stone-600">
                                  Active students and finalized attendance across every center.
                                </p>
                              </div>
                              <div className="flex gap-2">
                                <span className="rounded-lg bg-white px-3 py-2 text-xs text-stone-600">
                                  <strong className="block text-base text-emerald-900">
                                    {overallCenterSummary.activeStudentCount}
                                  </strong>
                                  Active students
                                </span>
                                <span className="rounded-lg bg-white px-3 py-2 text-xs text-stone-600">
                                  <strong className="block text-base text-emerald-900">
                                    {overallCenterSummary.centerCount}
                                  </strong>
                                  Active centers
                                </span>
                              </div>
                            </div>
                            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
                              {overallCenterSummary.weeks.map((week, index) => (
                                <div className="rounded-lg bg-white px-2.5 py-2" key={week.date}>
                                  <p className="text-[11px] text-stone-500">
                                    Week {index + 1} · {dateLabel(week.date)}
                                  </p>
                                  <p className="mt-0.5 text-sm font-semibold">
                                    {week.presentCount === null
                                      ? "Not finalized"
                                      : `${week.presentCount} present`}
                                  </p>
                                </div>
                              ))}
                            </div>
                          </article>
                          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                            {centerSummary.map(({ center, studentCount, weeks }) => (
                              <article
                                className="rounded-xl border border-stone-200 bg-stone-50 p-4"
                                key={center.id}
                              >
                                <div className="flex items-center justify-between gap-3">
                                  <h4 className="font-semibold">{center.name}</h4>
                                  <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-emerald-900">
                                    {studentCount} active students
                                  </span>
                                </div>
                                <div className="mt-3 grid grid-cols-2 gap-2">
                                  {weeks.map((week, index) => (
                                    <div
                                      className="min-h-14 rounded-lg bg-white px-2.5 py-2"
                                      key={week.date}
                                    >
                                      <p className="text-[11px] leading-4 text-stone-500">
                                        <span className="block">Week {index + 1}</span>
                                        <span className="block whitespace-nowrap">
                                          {dateLabel(week.date)}
                                        </span>
                                      </p>
                                      <p className="mt-0.5 text-sm font-semibold leading-4">
                                        {week.presentCount === null
                                          ? "—"
                                          : `${week.presentCount} present`}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              </article>
                            ))}
                          </div>
                        </>
                      ) : (
                        <p className="rounded-xl bg-stone-50 p-4 text-sm text-stone-500">
                          No centers yet. Add one from Enrollment &amp; students.
                        </p>
                      )}
                    </div>
                  </section>
                </div>
              )}

              {loading ? (
                <p className="rounded-xl bg-stone-50 p-5 text-sm text-stone-500">
                  Loading attendance…
                </p>
              ) : (
                <>
                  <div className="hidden">
                    {sundays.map((date, index) => (
                      <article
                        className="rounded-xl border border-stone-200 bg-stone-50 p-3"
                        key={date}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-semibold">Week {index + 1}</h3>
                            <p className="mt-0.5 text-xs text-stone-600">
                              {dateLabel(date, { year: "numeric" })}
                            </p>
                          </div>
                          <span className="text-right text-[11px] text-stone-500">
                            {date > today
                              ? "Upcoming"
                              : savingDate === date
                                ? "Saving..."
                                : pendingDrafts[date]
                                  ? "Saving draft..."
                                  : weekStates[date]?.status === "finalized"
                                    ? hasUnsavedChanges(date)
                                      ? "Unsaved changes"
                                      : "Finalized"
                                    : weekStates[date]?.status === "draft"
                                      ? hasUnsavedChanges(date)
                                        ? "Unsaved changes restored"
                                        : "Draft saved"
                                      : "Not recorded"}
                          </span>
                        </div>
                        <button
                          className="mt-3 min-h-10 w-full rounded-lg bg-emerald-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                          disabled={
                            loading ||
                            savingDate === date ||
                            pendingDrafts[date] ||
                            visibleStudents.length === 0 ||
                            !canSaveRollCall ||
                            date > today ||
                            (weekStates[date]?.status === "finalized" && !hasUnsavedChanges(date))
                          }
                          onClick={() => finalizeWeek(date)}
                          type="button"
                        >
                          {savingDate === date ? "Saving..." : "Save attendance"}
                        </button>
                      </article>
                    ))}
                  </div>

                  <div className="hidden">
                    {pageStudents.map((student) => (
                      <article
                        className="rounded-xl border border-stone-200 bg-white p-3"
                        key={student.id}
                      >
                        <div className="border-b border-stone-100 pb-3">
                          <h3 className="text-sm font-semibold">{studentName(student)}</h3>
                          <p className="mt-0.5 text-xs text-stone-500">{student.centerName}</p>
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2">
                          {sundays.map((date, index) => {
                            const checked = (selected[date] ?? new Set<number>()).has(student.id);
                            return (
                              <label
                                className="flex min-h-16 cursor-pointer items-center gap-2 rounded-lg border border-stone-100 bg-stone-50 px-2.5 py-2 text-xs text-stone-700"
                                key={date}
                              >
                                <input
                                  aria-label={`${studentName(student)} present on ${dateLabel(date, { year: "numeric" })}`}
                                  checked={checked}
                                  className="size-4 shrink-0 rounded border-stone-300"
                                  disabled={
                                    !permissions.update || date > today || savingDate === date
                                  }
                                  onChange={(event) =>
                                    setPresent(date, student.id, event.target.checked)
                                  }
                                  type="checkbox"
                                />
                                <span>
                                  <span className="block font-semibold">Week {index + 1}</span>
                                  <span className="mt-0.5 block text-[11px] text-stone-500">
                                    {dateLabel(date, { year: "numeric" })}
                                  </span>
                                  <span className="mt-0.5 block">
                                    {checked ? "Present" : "Mark present"}
                                  </span>
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </article>
                    ))}
                    {!visibleStudents.length && (
                      <p className="rounded-xl border border-stone-200 bg-white px-4 py-8 text-center text-sm text-stone-500">
                        {activeStudents.length
                          ? "No students match this search or center."
                          : "Enroll students to begin taking attendance."}
                      </p>
                    )}
                  </div>

                  <div className="mb-3 lg:hidden">
                    <label className="block text-sm font-medium">
                      Attendance week
                      <select
                        className={`${inputClass} mt-2`}
                        onChange={(event) => setMobileWeekDate(event.target.value)}
                        value={activeMobileWeek}
                      >
                        {sundays.map((date, index) => (
                          <option key={date} value={date}>
                            Week {index + 1} - {dateLabel(date, { year: "numeric" })}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-stone-200 lg:hidden">
                    <table className="w-full min-w-[22rem] border-separate border-spacing-0 text-left text-sm">
                      <thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
                        <tr>
                          <th className="sticky left-0 z-20 min-w-36 border-b border-stone-200 bg-stone-50 px-3 py-3">
                            Student
                          </th>
                          {activeMobileWeek && (
                            <th className="min-w-40 border-b border-stone-200 px-3 py-2 text-center">
                              <span className="block">
                                Week {sundays.indexOf(activeMobileWeek) + 1}
                              </span>
                              <span className="mt-1 block normal-case tracking-normal">
                                {dateLabel(activeMobileWeek, { year: "numeric" })}
                              </span>
                              <span className="mt-1 block text-[11px] font-medium normal-case tracking-normal text-stone-500">
                                {dateLabel(activeMobileWeek, { weekday: "long" })}
                                {savingDate === activeMobileWeek
                                  ? " - Saving"
                                  : pendingDrafts[activeMobileWeek]
                                    ? " - Saving draft"
                                    : weekStates[activeMobileWeek]?.status === "finalized"
                                      ? hasUnsavedChanges(activeMobileWeek)
                                        ? " - Unsaved changes"
                                        : " - Finalized"
                                      : weekStates[activeMobileWeek]?.status === "draft"
                                        ? " - Draft saved"
                                        : " - Not recorded"}
                              </span>
                              <button
                                className="mt-2 rounded-lg bg-emerald-900 px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                                hidden={!permissions.update}
                                disabled={
                                  loading ||
                                  savingDate === activeMobileWeek ||
                                  pendingDrafts[activeMobileWeek] ||
                                  visibleStudents.length === 0 ||
                                  !canSaveRollCall ||
                                  activeMobileWeek > today ||
                                  (weekStates[activeMobileWeek]?.status === "finalized" &&
                                    !hasUnsavedChanges(activeMobileWeek))
                                }
                                onClick={() => finalizeWeek(activeMobileWeek)}
                                type="button"
                              >
                                {savingDate === activeMobileWeek ? "Saving" : "Save attendance"}
                              </button>
                            </th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {pageStudents.map((student) => {
                          const checked = (selected[activeMobileWeek] ?? new Set<number>()).has(
                            student.id,
                          );
                          return (
                            <tr key={student.id}>
                              <th className="sticky left-0 z-10 min-w-36 border-b border-stone-100 bg-white px-3 py-3 text-left font-medium">
                                <span className="block">{studentName(student)}</span>
                                <span className="mt-0.5 block text-xs font-normal text-stone-500">
                                  {student.centerName}
                                </span>
                              </th>
                              <td className="border-b border-stone-100 px-3 py-3 text-center">
                                <label className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg px-2 text-xs font-medium text-stone-700">
                                  <input
                                    aria-label={`${studentName(student)} present on ${dateLabel(activeMobileWeek, { year: "numeric" })}`}
                                    checked={checked}
                                    className="size-4 rounded border-stone-300"
                                    disabled={
                                      !permissions.update ||
                                      activeMobileWeek > today ||
                                      savingDate === activeMobileWeek
                                    }
                                    onChange={(event) =>
                                      setPresent(activeMobileWeek, student.id, event.target.checked)
                                    }
                                    type="checkbox"
                                  />
                                  Present
                                </label>
                              </td>
                            </tr>
                          );
                        })}
                        {!visibleStudents.length && (
                          <tr>
                            <td className="px-4 py-8 text-center text-stone-500" colSpan={2}>
                              {activeStudents.length
                                ? "No students match this search or center."
                                : "Enroll students to begin taking attendance."}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="hidden overflow-x-auto rounded-xl border border-stone-200 lg:block">
                    <table className="w-full min-w-[54rem] border-separate border-spacing-0 text-left text-sm">
                      <thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
                        <tr>
                          <th className="sticky left-0 z-20 min-w-28 border-b border-stone-200 bg-stone-50 px-2 py-2 sm:min-w-56 sm:px-4 sm:py-3">
                            Student
                          </th>
                          {sundays.map((date, index) => (
                            <th
                              className="min-w-36 border-b border-stone-200 px-3 py-2 text-center"
                              key={date}
                            >
                              <span className="block">Week {index + 1}</span>
                              <span className="mt-1 block normal-case tracking-normal">
                                {dateLabel(date, { year: "numeric" })}
                              </span>
                              <span
                                className={`mt-1 block text-[11px] font-medium normal-case tracking-normal ${weekStates[date]?.status === "finalized" ? "text-emerald-800" : "text-stone-400"}`}
                              >
                                {date > today
                                  ? "Upcoming"
                                  : savingDate === date
                                    ? "Saving…"
                                    : pendingDrafts[date]
                                      ? "Saving draft…"
                                      : weekStates[date]?.status === "finalized"
                                        ? hasUnsavedChanges(date)
                                          ? "Unsaved changes"
                                          : "Finalized"
                                        : weekStates[date]?.status === "draft"
                                          ? "Draft saved · finish later"
                                          : "Not recorded"}
                              </span>
                              <button
                                className="mt-2 rounded-lg bg-emerald-900 px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                                hidden={!permissions.update}
                                disabled={
                                  loading ||
                                  savingDate === date ||
                                  pendingDrafts[date] ||
                                  visibleStudents.length === 0 ||
                                  !canSaveRollCall ||
                                  date > today ||
                                  (weekStates[date]?.status === "finalized" &&
                                    !hasUnsavedChanges(date))
                                }
                                onClick={() => finalizeWeek(date)}
                                type="button"
                              >
                                {savingDate === date ? "Saving attendance" : "Save attendance"}
                              </button>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {pageStudents.map((student) => (
                          <tr key={student.id}>
                            <th className="sticky left-0 z-10 min-w-28 border-b border-stone-100 bg-white px-2 py-2 text-left font-medium sm:min-w-56 sm:px-4 sm:py-3">
                              <span className="block">{studentName(student)}</span>
                              <span className="mt-0.5 block text-xs font-normal text-stone-500">
                                {student.centerName}
                              </span>
                            </th>
                            {sundays.map((date) => {
                              const checked = (selected[date] ?? new Set<number>()).has(student.id);
                              return (
                                <td
                                  className="border-b border-stone-100 px-3 py-3 text-center"
                                  key={date}
                                >
                                  <label className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg px-3 text-xs font-medium text-stone-700 hover:bg-emerald-50">
                                    <input
                                      aria-label={`${studentName(student)} present on ${dateLabel(date, { year: "numeric" })}`}
                                      checked={checked}
                                      className="size-4 rounded border-stone-300"
                                      disabled={
                                        !permissions.update || date > today || savingDate === date
                                      }
                                      onChange={(event) =>
                                        setPresent(date, student.id, event.target.checked)
                                      }
                                      type="checkbox"
                                    />{" "}
                                    Present
                                  </label>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                        {!visibleStudents.length && (
                          <tr>
                            <td
                              className="px-4 py-10 text-center text-stone-500"
                              colSpan={sundays.length + 1}
                            >
                              {activeStudents.length
                                ? "No students match this search or center."
                                : "Enroll students to begin taking attendance."}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="mt-7">
              <div className="mb-5 grid gap-3 sm:grid-cols-3">
                <article className="rounded-xl bg-emerald-50 p-4">
                  <p className="text-xs font-medium text-stone-600">Active students</p>
                  <p className="mt-1 text-2xl font-semibold text-emerald-950">
                    {visibleStudents.length}
                  </p>
                </article>
                <article className="rounded-xl bg-stone-50 p-4">
                  <p className="text-xs font-medium text-stone-600">Centers</p>
                  <p className="mt-1 text-2xl font-semibold">{visibleCenterCount}</p>
                </article>
                <article className="rounded-xl bg-stone-50 p-4">
                  <p className="text-xs font-medium text-stone-600">Saved Sundays this month</p>
                  <p className="mt-1 text-2xl font-semibold">
                    {finalizedSundays.length} / {sundays.length}
                  </p>
                </article>
              </div>
              <h2 className="text-lg font-semibold">Attendance monitoring</h2>
              <p className="mt-1 text-sm text-stone-500">
                Ranked from strongest attendance to lowest. Only saved Sundays are counted.
              </p>
              <p className="mt-2 text-xs text-stone-500">
                Strong attendance: 80% or more · Needs follow-up: below 50%.
              </p>
              {finalizedSundays.length === 0 ? (
                <p className="mt-4 rounded-xl bg-stone-50 p-5 text-sm text-stone-500">
                  No Sunday attendance has been saved for this month yet.
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto rounded-xl border border-stone-200">
                  <table className="w-full min-w-[38rem] text-left text-sm">
                    <thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
                      <tr>
                        <th className="px-4 py-3">Rank</th>
                        <th className="px-4 py-3">Student</th>
                        <th className="px-4 py-3">Center</th>
                        <th className="px-4 py-3">Attendance</th>
                        <th className="px-4 py-3">Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {pageMonitoring.map((item, index) => (
                        <tr key={item.student.id}>
                          <td className="px-4 py-3 text-stone-500">
                            {(currentPage - 1) * TABLE_PAGE_SIZE + index + 1}
                          </td>
                          <td className="px-4 py-3 font-medium">{studentName(item.student)}</td>
                          <td className="px-4 py-3 text-stone-600">{item.student.centerName}</td>
                          <td className="px-4 py-3">
                            {item.attended} / {item.total} Sundays
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex min-w-16 justify-center rounded-full px-2.5 py-1 text-xs font-bold ${item.percentage === null ? "bg-stone-100 text-stone-600" : item.percentage >= 80 ? "bg-emerald-50 text-emerald-900" : item.percentage >= 50 ? "bg-amber-50 text-amber-800" : "bg-red-50 text-red-800"}`}
                            >
                              {item.percentage === null ? "No data" : `${item.percentage}%`}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
          <Pagination
            currentPage={currentPage}
            totalItems={tab === "present" ? visibleStudents.length : monitoring.length}
            onPageChange={setPage}
            itemLabel={tab === "present" ? "students" : "monitoring records"}
          />
        </section>
      </div>
      <FeedbackToast
        kind={error ? "error" : "success"}
        message={error || notice}
        onDismiss={() => {
          setError("");
          setNotice("");
        }}
      />
    </main>
  );
}
