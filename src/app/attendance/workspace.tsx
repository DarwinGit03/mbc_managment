"use client";

import Link from "next/link";
import { BrandLogo } from "@/app/components/brand-logo";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { MEMBER_STATUSES, type MemberStatus, type MeetingType, type Role } from "@/lib/domain";
import { apiErrorMessage } from "@/lib/client/api-error";
import { Pagination, TABLE_PAGE_SIZE } from "@/app/components/pagination";
import { TableAction } from "@/app/components/table-action";
import { FeedbackToast, useConfirmDialog } from "@/app/components/feedback";
import { SearchableSelect } from "@/app/components/searchable-select";
import { LogoutButton } from "@/app/dashboard/logout-button";
import { uppercaseText } from "@/lib/text-format";
import type { ModuleActionAccess } from "@/lib/server/module-access";

type RosterMember = {
  id: number;
  first_name: string;
  last_name: string;
  phone: string | null;
  email: string | null;
  status: MemberStatus;
};
type MonitoringService = { consecutiveMisses: number; lastAttendedDate: string | null };
type MonitoringMember = {
  id: number;
  firstName: string;
  lastName: string;
  preferredName: string | null;
  status: MemberStatus;
  nextFollowUpDate: string | null;
  lastFollowUpDate: string | null;
  services: {
    sunday_attendance: MonitoringService;
    sunday_service: MonitoringService;
    gospel_hour: MonitoringService;
    prayer_meeting: MonitoringService;
  };
};
type Followup = {
  id: number;
  shepherdingTypeName: string | null;
  actionNote: string;
  nextFollowUpDate: string | null;
  createdByName: string;
  createdAt: string;
};
type ShepherdingType = { id: number; name: string };
type WeekAttendancePayload = {
  members: RosterMember[];
  activeMemberCount: number;
  presentByType: { prayer_meeting: number[]; sunday_service: number[]; gospel_hour: number[] };
  sessions: { id: number; meeting_type: MeetingType; status: "draft" | "finalized" }[];
};
const monitoringServices = [
  {
    type: "sunday_attendance" as const,
    label: "Sunday Service",
    schedule: "Missed all Sunday services",
  },
  { type: "sunday_service" as const, label: "Worship Service", schedule: "Sunday at 9:30 AM" },
  { type: "gospel_hour" as const, label: "Gospel Hour", schedule: "Sunday at 5:00 PM" },
  { type: "prayer_meeting" as const, label: "Prayer Meeting", schedule: "Wednesday" },
];
const inputClass =
  "rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-700";

function dateInManila() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (name: string) => parts.find((part) => part.type === name)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}
function mondayOfWeek(date: string) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() - ((value.getUTCDay() + 6) % 7));
  return value.toISOString().slice(0, 10);
}
function addDays(date: string, days: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
function hasSelectedFinalizedSession(
  statuses: Record<MeetingType, "draft" | "finalized" | null>,
  selected: Record<MeetingType, boolean>,
) {
  return (Object.keys(selected) as MeetingType[]).some(
    (type) => selected[type] && statuses[type] === "finalized",
  );
}
function displayDate(date: string | null) {
  if (!date) return "No recorded attendance";
  return new Intl.DateTimeFormat("en-PH", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(`${date}T12:00:00+08:00`));
}
function formatServiceDate(date: string) {
  return new Intl.DateTimeFormat("en-PH", {
    timeZone: "Asia/Manila",
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date(`${date}T12:00:00+08:00`));
}

export function AttendanceWorkspace({
  displayName,
  role,
  permissions,
}: {
  displayName: string;
  role: Role;
  permissions: ModuleActionAccess;
}) {
  const [today] = useState(() => dateInManila());
  const [tab, setTab] = useState<"rollcall" | "monitoring">("rollcall");
  const [weekStart, setWeekStart] = useState(() => mondayOfWeek(dateInManila()));
  const [statusFilter, setStatusFilter] = useState<MemberStatus | "all">("active");
  const [roster, setRoster] = useState<RosterMember[]>([]);
  const [activeMemberCount, setActiveMemberCount] = useState(0);
  const [present, setPresent] = useState<Set<number>>(new Set());
  const [gospelPresent, setGospelPresent] = useState<Set<number>>(new Set());
  const [worshipPresent, setWorshipPresent] = useState<Set<number>>(new Set());
  const [selectedServices, setSelectedServices] = useState<Record<MeetingType, boolean>>({
    prayer_meeting: true,
    sunday_service: true,
    gospel_hour: true,
  });
  const [sessionStatuses, setSessionStatuses] = useState<
    Record<MeetingType, "draft" | "finalized" | null>
  >({ prayer_meeting: null, sunday_service: null, gospel_hour: null });
  const [monitoring, setMonitoring] = useState<MonitoringMember[]>([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [followupMember, setFollowupMember] = useState<MonitoringMember | null>(null);
  const [followups, setFollowups] = useState<Followup[]>([]);
  const [shepherdingTypes, setShepherdingTypes] = useState<ShepherdingType[]>([]);
  const [shepherdingTypeId, setShepherdingTypeId] = useState("");
  const [showShepherdingTypeManager, setShowShepherdingTypeManager] = useState(false);
  const [savingShepherdingType, setSavingShepherdingType] = useState(false);
  const [followupNote, setFollowupNote] = useState("");
  const [nextFollowUpDate, setNextFollowUpDate] = useState("");
  const [followupBusy, setFollowupBusy] = useState(false);
  const [followupLoading, setFollowupLoading] = useState(false);
  const [followupError, setFollowupError] = useState("");
  const confirmation = useConfirmDialog();

  const loadRollcall = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(
        `/api/attendance/week?weekStart=${weekStart}&status=${statusFilter}`,
        { cache: "no-store" },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not load weekly attendance."));
      const payload = data as WeekAttendancePayload;
      setRoster(payload.members);
      setActiveMemberCount(payload.activeMemberCount);
      setPresent(new Set(payload.presentByType.prayer_meeting));
      setWorshipPresent(new Set(payload.presentByType.sunday_service));
      setGospelPresent(new Set(payload.presentByType.gospel_hour));
      setSelectedServices({ prayer_meeting: true, sunday_service: true, gospel_hour: true });
      setSessionStatuses({
        prayer_meeting:
          payload.sessions.find((session) => session.meeting_type === "prayer_meeting")?.status ??
          null,
        sunday_service:
          payload.sessions.find((session) => session.meeting_type === "sunday_service")?.status ??
          null,
        gospel_hour:
          payload.sessions.find((session) => session.meeting_type === "gospel_hour")?.status ??
          null,
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load roll call.");
    } finally {
      setLoading(false);
    }
  }, [weekStart, statusFilter]);

  const loadMonitoring = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/attendance/monitoring?status=${statusFilter}`, {
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(apiErrorMessage(data, "Could not load attendance monitoring."));
      setMonitoring(data.rows as MonitoringMember[]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load attendance monitoring.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  // Loading data here synchronizes this screen with the protected API.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (tab === "rollcall") void loadRollcall();
    else void loadMonitoring();
  }, [tab, loadRollcall, loadMonitoring]);
  const filteredRoster = useMemo(
    () =>
      roster.filter((member) =>
        `${member.first_name} ${member.last_name} ${member.email ?? ""} ${member.phone ?? ""}`
          .toLowerCase()
          .includes(search.toLowerCase()),
      ),
    [roster, search],
  );
  const activeRoster = useMemo(
    () => roster.filter((member) => member.status === "active"),
    [roster],
  );
  const filteredMonitoring = useMemo(
    () =>
      monitoring.filter((member) =>
        `${member.firstName} ${member.lastName} ${member.preferredName ?? ""}`
          .toLowerCase()
          .includes(search.toLowerCase()),
      ),
    [monitoring, search],
  );
  const pageRows = filteredMonitoring.slice((page - 1) * TABLE_PAGE_SIZE, page * TABLE_PAGE_SIZE);

  async function save(finalize: boolean) {
    const serviceTypes = (Object.keys(selectedServices) as MeetingType[]).filter(
      (type) => selectedServices[type],
    );
    if (!serviceTypes.length) {
      setError("Select at least one service to save for this week.");
      return;
    }
    const activePresentIds = (ids: Set<number>) =>
      [...ids].filter((id) =>
        roster.some((member) => member.id === id && member.status === "active"),
      );
    const hasFinalized = serviceTypes.some((type) => sessionStatuses[type] === "finalized");
    if (
      hasFinalized &&
      !(await confirmation.confirm({
        title: "Correct finalized attendance?",
        message:
          "This roll call is already finalized. Saving will update the attendance record and recalculate missed counts.",
        confirmLabel: "Save correction",
      }))
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/attendance/week", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weekStart,
          prayerPresentMemberIds: activePresentIds(present),
          worshipPresentMemberIds: activePresentIds(worshipPresent),
          gospelPresentMemberIds: activePresentIds(gospelPresent),
          serviceTypes,
          finalize,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not save weekly attendance."));
      const status = finalize ? "finalized" : "draft";
      setSessionStatuses((current) => ({
        ...current,
        ...Object.fromEntries(serviceTypes.map((type) => [type, status])),
      }));
      const serviceNames = serviceTypes
        .map((type) => (type === "prayer_meeting" ? "PM" : type === "sunday_service" ? "WS" : "GH"))
        .join(", ");
      setNotice(
        finalize
          ? `${serviceNames} finalized. Unmarked members count absent for these services.`
          : `${serviceNames} saved as draft. Missed counts are unchanged.`,
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save attendance.");
    } finally {
      setBusy(false);
    }
  }

  async function openFollowup(member: MonitoringMember) {
    setFollowupMember(member);
    setFollowups([]);
    setShepherdingTypes([]);
    setShepherdingTypeId("");
    setFollowupNote("");
    setNextFollowUpDate("");
    setFollowupError("");
    setFollowupLoading(true);
    try {
      const [followupsResponse, typesResponse] = await Promise.all([
        fetch(`/api/members/${member.id}/followups`, { cache: "no-store" }),
        fetch("/api/shepherding-types", { cache: "no-store" }),
      ]);
      const [followupsData, typesData] = await Promise.all([
        followupsResponse.json(),
        typesResponse.json(),
      ]);
      if (!followupsResponse.ok) {
        throw new Error(apiErrorMessage(followupsData, "Could not load follow-up history."));
      }
      if (!typesResponse.ok) {
        throw new Error(apiErrorMessage(typesData, "Could not load shepherding types."));
      }
      const loadedTypes = typesData.shepherdingTypes as ShepherdingType[];
      setFollowups(followupsData.followups as Followup[]);
      setShepherdingTypes(loadedTypes);
      setShepherdingTypeId("");
    } catch (cause) {
      setFollowupError(
        cause instanceof Error ? cause.message : "Could not load follow-up history.",
      );
    } finally {
      setFollowupLoading(false);
    }
  }

  async function addFollowup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!followupMember || followupNote.trim().length < 2) return;
    setFollowupBusy(true);
    setFollowupError("");
    setNotice("");
    try {
      const response = await fetch(`/api/members/${followupMember.id}/followups`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shepherdingTypeId: shepherdingTypeId ? Number(shepherdingTypeId) : null,
          actionNote: followupNote,
          nextFollowUpDate,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not save the follow-up."));
      const savedFollowup = data.followup as Followup;
      setFollowups((current) => [savedFollowup, ...current]);
      setMonitoring((current) =>
        current.map((item) =>
          item.id === followupMember.id
            ? { ...item, nextFollowUpDate: savedFollowup.nextFollowUpDate, lastFollowUpDate: today }
            : item,
        ),
      );
      setNotice("Follow-up recorded successfully.");
      setFollowupNote("");
      setNextFollowUpDate("");
    } catch (cause) {
      setFollowupError(cause instanceof Error ? cause.message : "Could not save the follow-up.");
    } finally {
      setFollowupBusy(false);
    }
  }

  async function addShepherdingType(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (role !== "admin") return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const name = String(form.get("name") ?? "").trim();
    if (!name) return;

    setSavingShepherdingType(true);
    setFollowupError("");
    try {
      const response = await fetch("/api/shepherding-types", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(apiErrorMessage(data, "Could not add the shepherding type."));
      }
      const added = { id: Number(data.id), name: String(data.name) };
      setShepherdingTypes((current) =>
        [...current, added].sort((a, b) => a.name.localeCompare(b.name)),
      );
      setShepherdingTypeId(String(added.id));
      setNotice("Shepherding type added.");
      formElement.reset();
    } catch (cause) {
      setFollowupError(
        cause instanceof Error ? cause.message : "Could not add the shepherding type.",
      );
    } finally {
      setSavingShepherdingType(false);
    }
  }

  async function removeShepherdingType(type: ShepherdingType) {
    if (role !== "admin") return;
    if (
      !(await confirmation.confirm({
        title: "Remove this shepherding type?",
        message: `Remove ${type.name} from the available types? Existing follow-up history will keep its saved type name.`,
        confirmLabel: "Remove type",
        danger: true,
      }))
    ) {
      return;
    }

    try {
      const response = await fetch(`/api/shepherding-types/${type.id}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(apiErrorMessage(data, "Could not remove the shepherding type."));
      }
      setShepherdingTypes((current) => current.filter((item) => item.id !== type.id));
      if (shepherdingTypeId === String(type.id)) setShepherdingTypeId("");
      setNotice("Shepherding type removed.");
    } catch (cause) {
      setFollowupError(
        cause instanceof Error ? cause.message : "Could not remove the shepherding type.",
      );
    }
  }

  return (
    <main className="min-h-screen bg-[#faf9f6] text-stone-900">
      <header className="sticky top-0 z-40 border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4 sm:px-10">
          <Link className="flex items-center gap-3" href="/dashboard">
            <BrandLogo />
            <span>
              <span className="block text-sm font-semibold">MBC Management</span>
              <span className="block text-xs text-stone-500">Attendance workspace</span>
            </span>
          </Link>
          <div className="flex items-center gap-4">
            <span className="hidden text-right text-sm sm:block">
              {displayName}
              <span className="block text-xs capitalize text-stone-500">{role}</span>
            </span>
            <LogoutButton />
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-6 py-8 sm:px-10">
        <Link href="/dashboard" className="text-sm text-emerald-800 hover:underline">
          Back to workspace
        </Link>
        <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-800">
              Member care
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Attendance</h1>
            <p className="mt-2 text-sm text-stone-500">
              Take weekly roll call and follow up when someone misses three occurrences.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-stone-200 bg-white p-1">
              <button
                onClick={() => {
                  setTab("rollcall");
                  setSearch("");
                }}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm ${tab === "rollcall" ? "bg-emerald-900 text-white" : "text-stone-600"}`}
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
                onClick={() => {
                  setTab("monitoring");
                  setSearch("");
                  setPage(1);
                }}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm ${tab === "monitoring" ? "bg-emerald-900 text-white" : "text-stone-600"}`}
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
            </div>
            <label>
              <span className="sr-only">Filter attendance members by status</span>
              <select
                aria-label="Filter attendance members by status"
                value={statusFilter}
                onChange={(event) => {
                  setStatusFilter(event.target.value as MemberStatus | "all");
                  setPage(1);
                }}
                className={`${inputClass} min-w-40`}
              >
                <option value="active">Active</option>
                <option value="all">All Statuses</option>
                {MEMBER_STATUSES.filter((status) => status !== "active").map((status) => (
                  <option key={status} value={status}>
                    {status[0].toUpperCase() + status.slice(1)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        <FeedbackToast
          message={error || followupError}
          kind="error"
          onDismiss={() => {
            setError("");
            setFollowupError("");
          }}
        />
        <FeedbackToast message={notice} kind="success" onDismiss={() => setNotice("")} />
        {confirmation.dialog}
        {tab === "rollcall" ? (
          <section className="mt-6 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-7">
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:items-end">
              <label className="grid gap-1.5 text-sm font-medium">
                Week of (choose any date)
                <input
                  type="date"
                  className={inputClass}
                  value={weekStart}
                  max={mondayOfWeek(today)}
                  onChange={(event) => {
                    if (event.target.value) setWeekStart(mondayOfWeek(event.target.value));
                  }}
                />
              </label>
              <div className="rounded-xl bg-stone-50 px-4 py-3 text-sm text-stone-700">
                <span className="font-medium">Week:</span> {formatServiceDate(weekStart)}{" "}
                <span className="mx-1 text-stone-400">to</span>{" "}
                {formatServiceDate(addDays(weekStart, 6))}
                <span className="mt-1 block text-xs text-stone-500">
                  PM Wednesday {formatServiceDate(addDays(weekStart, 2))} - WS and GH Sunday{" "}
                  {formatServiceDate(addDays(weekStart, 6))}
                </span>
              </div>
            </div>
            <div className="mt-4 rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-sm font-semibold text-stone-900">Attendance summary</h2>
                <p className="text-xs text-stone-500">Automatically follows the selected week</p>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  ["Active members", activeMemberCount, "Members"],
                  [
                    "PM · Wednesday",
                    present.size,
                    `${displayDate(addDays(weekStart, 2))} · ${sessionStatuses.prayer_meeting ?? "not saved"}`,
                  ],
                  [
                    "WS · Sunday",
                    worshipPresent.size,
                    `${displayDate(addDays(weekStart, 6))} · ${sessionStatuses.sunday_service ?? "not saved"}`,
                  ],
                  [
                    "GH · Sunday",
                    gospelPresent.size,
                    `${displayDate(addDays(weekStart, 6))} · ${sessionStatuses.gospel_hour ?? "not saved"}`,
                  ],
                ].map(([label, count, date]) => (
                  <article key={label} className="rounded-xl bg-white px-3 py-3">
                    <p className="text-xs font-medium text-stone-600">{label}</p>
                    <p className="mt-1 text-2xl font-semibold text-emerald-950">{count}</p>
                    <p className="mt-0.5 text-[11px] text-stone-500">{date}</p>
                  </article>
                ))}
              </div>
            </div>
            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="font-semibold">Weekly member checklist</h2>
                <p className="mt-1 max-w-2xl text-sm text-stone-500">
                  Check each service the member attended. Prayer Meeting is Wednesday; Worship
                  Service and Gospel Hour are Sunday.
                </p>
              </div>
              <input
                aria-label="Search active members"
                className={`${inputClass} w-full sm:max-w-72`}
                placeholder="Search members..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {(
                [
                  ["PM", "prayer_meeting"],
                  ["WS", "sunday_service"],
                  ["GH", "gospel_hour"],
                ] as const
              ).map(([label, key]) => {
                const status = sessionStatuses[key];
                return (
                  <label
                    key={key}
                    className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${selectedServices[key] ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-stone-200 bg-stone-50 text-stone-500"}`}
                  >
                    <input
                      type="checkbox"
                      className="size-4 accent-emerald-800"
                      checked={selectedServices[key]}
                      disabled={!permissions.update}
                      onChange={(event) =>
                        setSelectedServices((current) => ({
                          ...current,
                          [key]: event.target.checked,
                        }))
                      }
                    />
                    <span>{label}</span>
                    <span className="border-l border-current/20 pl-2">
                      {selectedServices[key]
                        ? status === "finalized"
                          ? "Finalized"
                          : status === "draft"
                            ? "Draft"
                            : "Selected"
                        : "Not selected"}
                    </span>
                  </label>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-stone-500">
              Uncheck a service that did not happen this week. No new roll call is created for it;
              existing saved records stay unchanged.
            </p>
            <div className="mt-4 border-y border-stone-100">
              <div className="hidden grid-cols-[minmax(0,1fr)_repeat(3,7rem)] items-center gap-3 bg-stone-50 px-3 py-3 text-xs font-semibold uppercase tracking-wide text-stone-500 sm:grid">
                <span>Member</span>
                <span className="text-center">PM</span>
                <span className="text-center">WS</span>
                <span className="text-center">GH</span>
              </div>
              {loading ? (
                <p className="py-10 text-center text-sm text-stone-500">
                  Loading weekly checklist...
                </p>
              ) : roster.length === 0 ? (
                <p className="py-8 text-center text-sm text-stone-500">
                  No members match this status.
                </p>
              ) : (
                filteredRoster.map((member) => (
                  <div
                    key={member.id}
                    className="grid grid-cols-3 gap-2 border-b border-stone-100 px-2 py-3 last:border-0 sm:grid-cols-[minmax(0,1fr)_repeat(3,7rem)] sm:items-center sm:gap-3 sm:px-3"
                  >
                    <div className="col-span-3 min-w-0 pb-1 sm:col-span-1 sm:pb-0">
                      <span className="block truncate text-sm font-medium">
                        {member.first_name} {member.last_name}
                      </span>
                      <span className="block truncate text-xs text-stone-500">
                        {member.email || member.phone || "No contact details"}
                      </span>
                      {member.status !== "active" && (
                        <span className="mt-1 inline-flex rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium capitalize text-stone-600">
                          {member.status} - view only
                        </span>
                      )}
                    </div>
                    {(
                      [
                        ["PM", "prayer_meeting", present, setPresent],
                        ["WS", "sunday_service", worshipPresent, setWorshipPresent],
                        ["GH", "gospel_hour", gospelPresent, setGospelPresent],
                      ] as const
                    ).map(([label, service, checked, setChecked]) => (
                      <label
                        key={service}
                        title={`${label} attendance`}
                        className={`flex min-h-12 items-center justify-center gap-2 rounded-lg border border-stone-200 bg-white px-2 text-xs font-medium text-stone-700 sm:min-h-10 sm:border-0 sm:bg-transparent ${member.status === "active" ? "cursor-pointer hover:bg-emerald-50" : "cursor-not-allowed opacity-50"}`}
                      >
                        <input
                          aria-label={`Mark ${member.first_name} ${member.last_name} present for ${label}`}
                          type="checkbox"
                          disabled={!permissions.update || member.status !== "active"}
                          className="size-4 accent-emerald-800"
                          checked={checked.has(member.id)}
                          onChange={(event) =>
                            setChecked((current) => {
                              const next = new Set(current);
                              if (event.target.checked) next.add(member.id);
                              else next.delete(member.id);
                              return next;
                            })
                          }
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                ))
              )}
            </div>
            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-stone-500">
                {activeRoster.filter((member) => present.has(member.id)).length} PM -{" "}
                {activeRoster.filter((member) => worshipPresent.has(member.id)).length} WS -{" "}
                {activeRoster.filter((member) => gospelPresent.has(member.id)).length} GH{" "}
                <span className="text-stone-400">/</span> {activeRoster.length} active members
              </p>
              {permissions.update && (
                <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
                  <button
                    disabled={
                      busy || loading || (statusFilter !== "active" && statusFilter !== "all")
                    }
                    onClick={() => void save(false)}
                    className="rounded-xl border border-stone-200 px-3 py-2.5 text-sm font-medium text-stone-700 disabled:opacity-50 sm:px-4"
                  >
                    {hasSelectedFinalizedSession(sessionStatuses, selectedServices)
                      ? "Save correction as draft"
                      : "Save draft"}
                  </button>
                  <button
                    disabled={
                      busy || loading || (statusFilter !== "active" && statusFilter !== "all")
                    }
                    onClick={() => void save(true)}
                    className="rounded-xl bg-emerald-900 px-3 py-2.5 text-sm font-medium text-white disabled:opacity-50 sm:px-4"
                  >
                    {busy
                      ? "Saving..."
                      : hasSelectedFinalizedSession(sessionStatuses, selectedServices)
                        ? "Save finalized correction"
                        : "Finalize selected"}
                  </button>
                </div>
              )}
            </div>
            <p className="mt-4 rounded-xl bg-stone-50 p-3 text-xs leading-5 text-stone-600">
              Finalize selected services when ready. Unmarked active members count as absent only
              for services that are finalized.
            </p>
          </section>
        ) : (
          <section className="mt-6 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold">Consecutive missed occurrences</h2>
                <p className="mt-1 text-sm text-stone-500">
                  Sunday Service counts one absence only after both Sunday roll calls are finalized
                  and the member is absent from both.
                </p>
              </div>
              <input
                aria-label="Search monitoring members"
                className={`${inputClass} w-full sm:w-72`}
                placeholder="Search members..."
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
              />
            </div>
            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[1100px] text-left text-sm">
                <thead>
                  <tr className="border-b border-stone-200 text-xs uppercase tracking-wide text-stone-400">
                    <th className="pb-3 pr-4">Member</th>
                    <th className="pb-3 px-3">Action</th>
                    {monitoringServices.map((item) => (
                      <th className="pb-3 px-3" key={item.type}>
                        {item.label}
                        <span className="mt-1 block normal-case tracking-normal">
                          {item.schedule}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {pageRows.map((member) => (
                    <tr key={member.id}>
                      <td className="min-w-[190px] py-4 pr-4">
                        <div>
                          {!permissions.update ? (
                            <span className="font-medium text-emerald-900">
                              {member.preferredName || member.firstName} {member.lastName}
                            </span>
                          ) : (
                            <Link
                              className="font-medium text-emerald-900 hover:underline"
                              href={`/members/${member.id}`}
                            >
                              {member.preferredName || member.firstName} {member.lastName}
                            </Link>
                          )}
                          <span className="ml-2 inline-flex rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium capitalize text-stone-600">
                            {member.status}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-4">
                        {permissions.create && (
                          <TableAction
                            icon="followup"
                            label={`Record follow-up for ${member.firstName} ${member.lastName}`}
                            onClick={() => void openFollowup(member)}
                            tone="green"
                          />
                        )}
                        <span className="mt-1 block whitespace-nowrap text-xs text-stone-500">
                          {member.lastFollowUpDate
                            ? `Last follow-up: ${displayDate(member.lastFollowUpDate)}`
                            : "No follow-up yet"}
                        </span>
                      </td>
                      {monitoringServices.map((item) => {
                        const service = member.services[item.type];
                        return (
                          <td className="px-3 py-4" key={item.type}>
                            <span
                              className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${service.consecutiveMisses >= 3 ? "bg-red-100 text-red-800" : service.consecutiveMisses > 0 ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800"}`}
                            >
                              {service.consecutiveMisses} missed
                            </span>
                            <p className="mt-1 text-xs text-stone-500">
                              Last attended: {displayDate(service.lastAttendedDate)}
                            </p>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredMonitoring.length === 0 && (
                <p className="py-8 text-center text-sm text-stone-500">
                  No active members match this search.
                </p>
              )}
            </div>
            <Pagination
              currentPage={page}
              totalItems={filteredMonitoring.length}
              onPageChange={setPage}
              itemLabel="members"
            />
            <p className="mt-3 text-xs text-stone-500">
              Three or more consecutive misses are highlighted for follow-up. Tracking starts from
              the first roll calls recorded here.
            </p>
          </section>
        )}
      </div>
      {followupMember && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-stone-950/40 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setFollowupMember(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="followup-title"
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-800">
                  Member care
                </p>
                <h2 id="followup-title" className="mt-1 text-xl font-semibold">
                  Follow up with {followupMember.preferredName || followupMember.firstName}{" "}
                  {followupMember.lastName}
                </h2>
                <p className="mt-1 text-sm text-stone-500">
                  Record the action taken and keep the previous history here.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close follow-up"
                onClick={() => setFollowupMember(null)}
                className="rounded-lg px-2 py-1 text-sm text-stone-500 hover:bg-stone-100"
              >
                Close
              </button>
            </div>
            <form
              onSubmit={addFollowup}
              className="mt-5 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end"
            >
              <label className="sm:col-span-2">
                <span className="mb-1.5 block text-sm font-medium text-stone-700">
                  Shepherding type (optional)
                </span>
                <SearchableSelect
                  options={shepherdingTypes.map((type) => ({
                    value: String(type.id),
                    label: type.name,
                  }))}
                  value={shepherdingTypeId}
                  onChange={setShepherdingTypeId}
                  placeholder="Choose a shepherding type (optional)"
                  inputClassName={`${inputClass} w-full`}
                  disabled={followupLoading || shepherdingTypes.length === 0}
                />
                {shepherdingTypes.length === 0 ? (
                  <span className="mt-1 block text-xs text-amber-800">
                    No shepherding types are available. You can still record a follow-up.
                  </span>
                ) : null}
                {role === "admin" && permissions.create && (
                  <button
                    type="button"
                    onClick={() => setShowShepherdingTypeManager(true)}
                    className="mt-2 text-sm font-semibold text-emerald-800 hover:underline"
                  >
                    Add or manage shepherding types
                  </button>
                )}
              </label>
              <label className="sm:col-span-2">
                <span className="mb-1.5 block text-sm font-medium text-stone-700">
                  Action taken *
                </span>
                <textarea
                  required
                  minLength={2}
                  maxLength={3000}
                  className={`${inputClass} w-full`}
                  rows={3}
                  placeholder="For example: called to check in and offered a ride to Sunday service"
                  value={followupNote}
                  onChange={(event) => setFollowupNote(event.target.value)}
                />
              </label>
              <label>
                <span className="mb-1.5 block text-sm font-medium text-stone-700">
                  Next follow-up date (optional)
                </span>
                <input
                  type="date"
                  className={inputClass}
                  value={nextFollowUpDate}
                  onChange={(event) => setNextFollowUpDate(event.target.value)}
                />
              </label>
              <button
                disabled={followupBusy || followupNote.trim().length < 2}
                className="rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
              >
                {followupBusy ? "Recording..." : "Record follow-up"}
              </button>
            </form>
            <div className="mt-6 space-y-3">
              <h3 className="text-sm font-semibold">Follow-up history</h3>
              {followupLoading ? (
                <p className="rounded-xl bg-stone-50 p-4 text-sm text-stone-500">
                  Loading follow-up history...
                </p>
              ) : followups.length === 0 ? (
                <p className="rounded-xl bg-stone-50 p-4 text-sm text-stone-500">
                  No follow-up actions recorded yet.
                </p>
              ) : (
                followups.map((item) => (
                  <article key={item.id} className="rounded-xl border border-stone-200 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {item.shepherdingTypeName && (
                          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900">
                            {item.shepherdingTypeName}
                          </span>
                        )}
                        <p className="text-xs font-medium text-stone-500">
                          {new Intl.DateTimeFormat("en-PH", {
                            dateStyle: "medium",
                            timeStyle: "short",
                            timeZone: "Asia/Manila",
                          }).format(new Date(item.createdAt))}{" "}
                          - {item.createdByName}
                        </p>
                      </div>
                      {item.nextFollowUpDate && (
                        <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">
                          Next follow-up:{" "}
                          {new Intl.DateTimeFormat("en-PH", {
                            dateStyle: "medium",
                            timeZone: "Asia/Manila",
                          }).format(new Date(`${item.nextFollowUpDate}T12:00:00+08:00`))}
                        </span>
                      )}
                    </div>
                    <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-stone-800">
                      {item.actionNote}
                    </p>
                  </article>
                ))
              )}
            </div>
          </section>
        </div>
      )}
      {showShepherdingTypeManager &&
        role === "admin" &&
        (permissions.create || permissions.delete) && (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-stone-950/55 p-4"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !savingShepherdingType) {
                setShowShepherdingTypeManager(false);
              }
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="shepherding-types-title"
              className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-6"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-800">
                    Member care
                  </p>
                  <h2 id="shepherding-types-title" className="mt-1 text-xl font-semibold">
                    Shepherding types
                  </h2>
                  <p className="mt-1 text-sm text-stone-500">
                    Manage the categories used to organize member follow-up history.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={savingShepherdingType}
                  onClick={() => setShowShepherdingTypeManager(false)}
                  className="rounded-lg px-2 py-1 text-sm text-stone-500 hover:bg-stone-100 disabled:opacity-50"
                >
                  Close
                </button>
              </div>
              {permissions.create && (
                <form
                  onSubmit={addShepherdingType}
                  className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end"
                >
                  <label className="min-w-0 flex-1">
                    <span className="mb-1.5 block text-sm font-medium text-stone-700">
                      New shepherding type
                    </span>
                    <input
                      autoCapitalize="characters"
                      className={`${inputClass} w-full`}
                      maxLength={120}
                      name="name"
                      onChange={(event) => {
                        event.currentTarget.value = uppercaseText(event.currentTarget.value);
                      }}
                      placeholder="e.g. HOME VISIT"
                      required
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={savingShepherdingType}
                    className="rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {savingShepherdingType ? "Adding..." : "Add type"}
                  </button>
                </form>
              )}
              <div className="mt-6">
                <h3 className="text-sm font-semibold">Available types</h3>
                {shepherdingTypes.length ? (
                  <ul className="mt-2 divide-y divide-stone-100 rounded-xl border border-stone-200">
                    {shepherdingTypes.map((type) => (
                      <li
                        key={type.id}
                        className="flex items-center justify-between gap-3 px-3 py-2.5"
                      >
                        <span className="text-sm font-medium">{type.name}</span>
                        {permissions.delete && (
                          <button
                            type="button"
                            onClick={() => void removeShepherdingType(type)}
                            className="shrink-0 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-800 hover:bg-red-50"
                          >
                            Remove
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 rounded-xl bg-stone-50 px-3 py-4 text-sm text-stone-500">
                    No shepherding types yet. Add one above to use it in member follow-ups.
                  </p>
                )}
              </div>
            </section>
          </div>
        )}
    </main>
  );
}
