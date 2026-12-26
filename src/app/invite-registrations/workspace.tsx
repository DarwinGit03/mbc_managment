"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { BrandLogo } from "@/app/components/brand-logo";
import { FeedbackToast, useConfirmDialog } from "@/app/components/feedback";
import { SearchableSelect } from "@/app/components/searchable-select";
import { TableAction } from "@/app/components/table-action";
import { LogoutButton } from "@/app/dashboard/logout-button";
import { apiErrorMessage } from "@/lib/client/api-error";
import type { Role } from "@/lib/domain";
import type { ModuleActionAccess } from "@/lib/server/module-access";
import { Pagination, TABLE_PAGE_SIZE } from "@/app/components/pagination";

type InviteRegistration = {
  id: number;
  firstName: string;
  surname: string | null;
  invitedBy: string | null;
  facebookInfo: string | null;
  birthday: string | null;
  address: string | null;
  contactNumber: string | null;
  email: string | null;
  contactPerson: string | null;
  contactPersonNumber: string | null;
  memberId: number | null;
  createdByName: string;
  createdAt: string;
  historyCount: number;
};

type InviteRecord = Omit<InviteRegistration, "id" | "createdByName" | "createdAt" | "historyCount">;
type PreviewRow = { rowNumber: number; record: InviteRecord | null; errors: string[] };
type Gathering = { id: number; title: string; startsAt: string; status: string };
type HistoryItem = {
  id: number;
  activityType: "event_invitation" | "personal_follow_up" | "discipleship";
  eventId: number | null;
  activityName: string;
  activityDate: string | null;
  notes: string | null;
  createdByName: string;
  createdAt: string;
};
type GatheringInvitee = {
  historyId: string;
  recordType: "Member" | "Invite";
  firstName: string;
  surname: string | null;
  invitedBy: string | null;
  contactNumber: string | null;
  email: string | null;
  gatheringDate: string | null;
  recordedAt: string;
};
type ActivityType = "event_invitation" | "discipleship";
type DiscipleshipActivity = { id: number; name: string };
type PendingNameUpdate = { firstName: string; surname: string; mergeIntoId: number };

const inputClass =
  "min-h-11 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm text-stone-900 outline-none placeholder:text-stone-400 focus:border-blue-700 focus:ring-2 focus:ring-blue-100";
const buttonClass =
  "min-h-10 rounded-xl bg-blue-900 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-stone-300";
function fullName(person: Pick<InviteRegistration, "firstName" | "surname">) {
  return [person.firstName, person.surname].filter(Boolean).join(" ");
}

function todayLocalDate() {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${today.getFullYear()}-${month}-${day}`;
}

function Field({
  label,
  name,
  type = "text",
  required = false,
  wide = false,
  url = false,
  defaultValue,
}: {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
  wide?: boolean;
  url?: boolean;
  defaultValue?: string | null;
}) {
  return (
    <label className={`block ${wide ? "sm:col-span-2" : ""}`}>
      <span className="mb-1.5 block text-sm font-medium text-stone-700">
        {label}
        {required ? " *" : ""}
      </span>
      <input
        className={inputClass}
        name={name}
        type={type}
        defaultValue={defaultValue ?? ""}
        required={required}
        inputMode={name.includes("Number") ? "numeric" : undefined}
        onChange={
          name.includes("Number")
            ? (event) => {
                event.currentTarget.value = event.currentTarget.value.replace(/\D/g, "");
              }
            : undefined
        }
        autoCapitalize={url || type === "email" ? "off" : "characters"}
        autoComplete={type === "email" ? "email" : undefined}
      />
    </label>
  );
}

function GatheringSelect({
  gatherings,
  name = "eventId",
  required = true,
  value,
  onChange,
}: {
  gatherings: Gathering[];
  name?: string;
  required?: boolean;
  value?: string;
  onChange?: (value: string) => void;
}) {
  const options = gatherings.map((gathering) => ({
    value: String(gathering.id),
    label: `${gathering.title} · ${gathering.startsAt.slice(0, 10)} · ${gathering.status}`,
  }));
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-stone-700">Gathering *</span>
      <SearchableSelect
        options={options}
        value={value ?? ""}
        onChange={onChange ?? (() => undefined)}
        placeholder="Search gatherings..."
        inputClassName={inputClass}
        disabled={gatherings.length === 0}
      />
      {name && <input type="hidden" name={name} value={value ?? ""} required={required} />}
      {gatherings.length === 0 && (
        <span className="mt-1 block text-xs text-amber-800">
          Create a gathering first in the Gatherings module.
        </span>
      )}
    </label>
  );
}

export function InviteRegistrationsWorkspace({
  displayName,
  role,
  permissions,
}: {
  displayName: string;
  role: Role;
  permissions: ModuleActionAccess;
}) {
  const [registrations, setRegistrations] = useState<InviteRegistration[]>([]);
  const [gatherings, setGatherings] = useState<Gathering[]>([]);
  const [discipleshipActivities, setDiscipleshipActivities] = useState<DiscipleshipActivity[]>([]);
  const [previewRows, setPreviewRows] = useState<PreviewRow[]>([]);
  const [confirmImport, setConfirmImport] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [deleteHistoryItem, setDeleteHistoryItem] = useState<HistoryItem | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [importEventId, setImportEventId] = useState("");
  const [syncEventId, setSyncEventId] = useState("");
  const [syncingGoogleSheets, setSyncingGoogleSheets] = useState(false);
  const [activityType, setActivityType] = useState<ActivityType>("event_invitation");
  const [showManualForm, setShowManualForm] = useState(false);
  const [showActivityManager, setShowActivityManager] = useState(false);
  const [discipleshipActivityId, setDiscipleshipActivityId] = useState("");
  const [activityEventId, setActivityEventId] = useState("");
  const [activityDate, setActivityDate] = useState("");
  const [savingActivityCatalog, setSavingActivityCatalog] = useState(false);
  const [historyPerson, setHistoryPerson] = useState<InviteRegistration | null>(null);
  const [editPerson, setEditPerson] = useState<InviteRegistration | null>(null);
  const [mergeMode, setMergeMode] = useState(false);
  const [pendingNameUpdate, setPendingNameUpdate] = useState<PendingNameUpdate | null>(null);
  const [convertPerson, setConvertPerson] = useState<InviteRegistration | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [showAllInviteHistory, setShowAllInviteHistory] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [savingManual, setSavingManual] = useState(false);
  const [savingActivity, setSavingActivity] = useState(false);
  const [gatheringReportId, setGatheringReportId] = useState("");
  const [gatheringSearch, setGatheringSearch] = useState("");
  const [gatheringRecordFilter, setGatheringRecordFilter] = useState<"all" | "Member" | "Invite">(
    "all",
  );
  const [gatheringPage, setGatheringPage] = useState(1);
  const [gatheringReportSort, setGatheringReportSort] = useState<"date" | "name">("date");
  const [gatheringReportDirection, setGatheringReportDirection] = useState<"asc" | "desc">("desc");
  const [gatheringInvitees, setGatheringInvitees] = useState<GatheringInvitee[]>([]);
  const [loadingGatheringReport, setLoadingGatheringReport] = useState(false);
  const [checkingDuplicates, setCheckingDuplicates] = useState(false);
  const [savingPerson, setSavingPerson] = useState(false);
  const [toast, setToast] = useState({ message: "", kind: "success" as "success" | "error" });
  const fileRef = useRef<HTMLInputElement>(null);
  const confirmation = useConfirmDialog();

  const loadRegistrations = useCallback(async () => {
    setLoading(true);
    try {
      const [response, activitiesResponse] = await Promise.all([
        fetch("/api/invite-registrations", { cache: "no-store" }),
        fetch("/api/invite-registrations/discipleship-activities", { cache: "no-store" }),
      ]);
      const [data, activitiesData] = await Promise.all([
        response.json(),
        activitiesResponse.json(),
      ]);
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not load registrations."));
      if (!activitiesResponse.ok) {
        throw new Error(apiErrorMessage(activitiesData, "Could not load discipleship activities."));
      }
      setRegistrations(data.registrations as InviteRegistration[]);
      setGatherings(data.gatherings as Gathering[]);
      setDiscipleshipActivities(activitiesData.activities as DiscipleshipActivity[]);
    } catch (cause) {
      setToast({
        message: cause instanceof Error ? cause.message : "Could not load registrations.",
        kind: "error",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Load the protected invite registration directory when this page opens.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadRegistrations();
  }, [loadRegistrations]);

  useEffect(() => {
    // The local date is read after hydration to keep prerendering deterministic.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setActivityDate(todayLocalDate());
  }, []);

  const visibleRegistrations = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return registrations;
    return registrations.filter((entry) =>
      [
        fullName(entry),
        entry.invitedBy,
        entry.email,
        entry.contactNumber,
        entry.contactPerson,
        entry.address,
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase()
        .includes(query),
    );
  }, [registrations, search]);
  const currentPage = Math.min(
    page,
    Math.max(1, Math.ceil(visibleRegistrations.length / TABLE_PAGE_SIZE)),
  );
  const pageRegistrations = visibleRegistrations.slice(
    (currentPage - 1) * TABLE_PAGE_SIZE,
    currentPage * TABLE_PAGE_SIZE,
  );
  const normalizedGatheringSearch = gatheringSearch.trim().toLocaleLowerCase();
  const visibleGatheringInvitees = gatheringInvitees.filter(
    (invitee) =>
      (gatheringRecordFilter === "all" || invitee.recordType === gatheringRecordFilter) &&
      [
        invitee.firstName,
        invitee.surname,
        invitee.invitedBy,
        invitee.contactNumber,
        invitee.email,
        invitee.recordType,
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase()
        .includes(normalizedGatheringSearch),
  );
  const gatheringInviteCount = visibleGatheringInvitees.filter(
    (invitee) => invitee.recordType === "Invite",
  ).length;
  const gatheringMemberCount = visibleGatheringInvitees.filter(
    (invitee) => invitee.recordType === "Member",
  ).length;
  const gatheringCurrentPage = Math.min(
    gatheringPage,
    Math.max(1, Math.ceil(visibleGatheringInvitees.length / TABLE_PAGE_SIZE)),
  );
  const pageGatheringInvitees = visibleGatheringInvitees.slice(
    (gatheringCurrentPage - 1) * TABLE_PAGE_SIZE,
    gatheringCurrentPage * TABLE_PAGE_SIZE,
  );

  const eligibleGatherings = useMemo(
    () =>
      gatherings.filter((gathering) =>
        ["upcoming", "ongoing", "completed"].includes(gathering.status),
      ),
    [gatherings],
  );

  async function previewFile(file: File | undefined) {
    setPreviewRows([]);
    setImportEventId("");
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.set("file", file);
      const response = await fetch("/api/invite-registrations/preview", {
        method: "POST",
        body: form,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not preview this file."));
      setPreviewRows(data.rows as PreviewRow[]);
      const invalid = (data.rows as PreviewRow[]).filter((row) => row.errors.length).length;
      setToast({
        message: invalid
          ? `File previewed. Please fix ${invalid} row${invalid === 1 ? "" : "s"} before importing.`
          : `${data.total} invite${data.total === 1 ? "e" : "es"} ready to import.`,
        kind: invalid ? "error" : "success",
      });
    } catch (cause) {
      setToast({
        message: cause instanceof Error ? cause.message : "Could not preview this file.",
        kind: "error",
      });
    } finally {
      setUploading(false);
    }
  }

  async function checkImportDuplicates(eventId: string) {
    setImportEventId(eventId);
    setPreviewRows((rows) =>
      rows.map((row) => ({
        ...row,
        errors: row.errors.filter((error) => !error.startsWith("Already uploaded")),
      })),
    );
    if (
      !eventId ||
      previewRows.some(
        (row) => !row.record || row.errors.some((error) => !error.startsWith("Already uploaded")),
      )
    ) {
      return;
    }
    setCheckingDuplicates(true);
    try {
      const response = await fetch("/api/invite-registrations/check-duplicates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId: Number(eventId),
          records: previewRows.map((row) => row.record),
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(apiErrorMessage(data, "Could not check duplicate records."));
      const duplicateMessages = new Map<number, string>();
      for (const duplicate of data.duplicates as { index: number; message: string }[]) {
        duplicateMessages.set(duplicate.index, duplicate.message);
      }
      setPreviewRows((rows) =>
        rows.map((row, index) => ({
          ...row,
          errors: [
            ...row.errors.filter((error) => !error.startsWith("Already uploaded")),
            ...(duplicateMessages.has(index)
              ? [`Already uploaded: ${duplicateMessages.get(index)}`]
              : []),
          ],
        })),
      );
    } catch (cause) {
      setToast({
        message: cause instanceof Error ? cause.message : "Could not check duplicate records.",
        kind: "error",
      });
    } finally {
      setCheckingDuplicates(false);
    }
  }

  async function importRows() {
    const records = previewRows.map((row) => row.record);
    if (
      !importEventId ||
      records.some((record) => !record) ||
      previewRows.some((row) => row.errors.length)
    ) {
      return;
    }
    setImporting(true);
    try {
      const response = await fetch("/api/invite-registrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ records, eventId: Number(importEventId) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not import registrations."));
      setPreviewRows([]);
      setConfirmImport(false);
      setShowUploadModal(false);
      setImportEventId("");
      if (fileRef.current) fileRef.current.value = "";
      setToast({
        message: `${data.imported} invite history record${data.imported === 1 ? "" : "s"} saved successfully.`,
        kind: "success",
      });
      await loadRegistrations();
    } catch (cause) {
      setToast({
        message: cause instanceof Error ? cause.message : "Could not import registrations.",
        kind: "error",
      });
    } finally {
      setImporting(false);
    }
  }

  async function syncGoogleSheets() {
    if (!syncEventId || syncingGoogleSheets) return;
    const gathering = eligibleGatherings.find((item) => String(item.id) === syncEventId);
    if (!gathering) return;
    const confirmed = await confirmation.confirm({
      title: "Sync invite registrations?",
      message: `Invite rows from the configured Google Sheets will be added to ${gathering.title} (${gathering.startsAt.slice(0, 10)}). Member rows will update member profiles and be recorded as registrations for this gathering. This records registrations, not attendance.`,
      confirmLabel: "Sync registrations",
    });
    if (!confirmed) return;
    setSyncingGoogleSheets(true);
    try {
      const response = await fetch("/api/invite-registrations/sync-google-sheets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId: Number(syncEventId) }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(apiErrorMessage(data, "Could not sync Google Sheets."));
      }
      setToast({
        message: `Sync complete: ${data.imported} invitees added, ${data.updated} invitees updated, ${data.members} members added, ${data.membersUpdated} members updated.`,
        kind: "success",
      });
      setShowUploadModal(false);
      setSyncEventId("");
      await loadRegistrations();
      if (gatheringReportId === syncEventId) await loadGatheringReport(syncEventId);
    } catch (cause) {
      setToast({
        message: cause instanceof Error ? cause.message : "Could not sync Google Sheets.",
        kind: "error",
      });
    } finally {
      setSyncingGoogleSheets(false);
    }
  }

  async function registerManually(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const discipleship = activityType === "discipleship";
    const body = {
      firstName: form.get("firstName"),
      surname: form.get("surname"),
      invitedBy: form.get("invitedBy"),
      facebookInfo: form.get("facebookInfo"),
      birthday: form.get("birthday") || null,
      address: form.get("address"),
      contactNumber: form.get("contactNumber"),
      email: form.get("email"),
      contactPerson: form.get("contactPerson"),
      contactPersonNumber: form.get("contactPersonNumber"),
      activityType,
      eventId: discipleship ? null : Number(form.get("eventId")),
      discipleshipActivityId: discipleship ? Number(discipleshipActivityId) : null,
      activityDate: discipleship ? activityDate || null : null,
      notes: form.get("notes") || "",
    };

    setSavingManual(true);
    try {
      const response = await fetch("/api/invite-registrations/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(apiErrorMessage(data, "Could not save invite registration."));
      setShowManualForm(false);
      setActivityType("event_invitation");
      setActivityEventId("");
      setToast({ message: "Invite registration and history saved successfully.", kind: "success" });
      await loadRegistrations();
    } catch (cause) {
      setToast({
        message: cause instanceof Error ? cause.message : "Could not save invite registration.",
        kind: "error",
      });
    } finally {
      setSavingManual(false);
    }
  }

  async function openHistory(person: InviteRegistration) {
    setHistoryPerson(person);
    setHistory([]);
    setShowAllInviteHistory(false);
    setActivityType("event_invitation");
    setActivityEventId("");
    setDiscipleshipActivityId("");
    setActivityDate(todayLocalDate());
    setHistoryLoading(true);
    try {
      const response = await fetch(`/api/invite-registrations/${person.id}/history`, {
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not load invite history."));
      setHistory(data.history as HistoryItem[]);
      setGatherings(data.gatherings as Gathering[]);
      setDiscipleshipActivities(data.discipleshipActivities as DiscipleshipActivity[]);
    } catch (cause) {
      setToast({
        message: cause instanceof Error ? cause.message : "Could not load invite history.",
        kind: "error",
      });
    } finally {
      setHistoryLoading(false);
    }
  }

  async function loadGatheringReport(
    eventId: string,
    sort = gatheringReportSort,
    direction = gatheringReportDirection,
  ) {
    setGatheringReportId(eventId);
    if (!eventId) {
      setGatheringInvitees([]);
      return;
    }
    setLoadingGatheringReport(true);
    try {
      const query = new URLSearchParams({ sort, direction });
      const response = await fetch(`/api/invite-registrations/gatherings/${eventId}?${query}`, {
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not load gathering records."));
      setGatheringInvitees(data.invitees as GatheringInvitee[]);
      setGatheringSearch("");
    } catch (cause) {
      setToast({
        message: cause instanceof Error ? cause.message : "Could not load gathering records.",
        kind: "error",
      });
    } finally {
      setLoadingGatheringReport(false);
    }
  }

  async function saveHistory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!historyPerson) return;
    const form = new FormData(event.currentTarget);
    const type = String(form.get("activityType")) as ActivityType;
    const body = {
      activityType: type,
      eventId: type === "event_invitation" ? Number(form.get("eventId")) : null,
      discipleshipActivityId: type === "discipleship" ? Number(discipleshipActivityId) : null,
      activityDate: type === "discipleship" ? activityDate || null : null,
      notes: form.get("notes") || "",
    };
    setSavingActivity(true);
    try {
      const response = await fetch(`/api/invite-registrations/${historyPerson.id}/history`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not save activity."));
      await openHistory(historyPerson);
      await loadRegistrations();
      setToast({ message: "Invite history updated successfully.", kind: "success" });
    } catch (cause) {
      setToast({
        message: cause instanceof Error ? cause.message : "Could not save activity.",
        kind: "error",
      });
    } finally {
      setSavingActivity(false);
    }
  }

  async function createDiscipleshipActivity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const name = String(form.get("name") ?? "").trim();
    if (!name) return;
    setSavingActivityCatalog(true);
    try {
      const response = await fetch("/api/invite-registrations/discipleship-activities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(apiErrorMessage(data, "Could not add this discipleship activity."));
      }
      await loadRegistrations();
      setDiscipleshipActivityId(String(data.id));
      setToast({ message: "Discipleship activity added.", kind: "success" });
      formElement.reset();
    } catch (cause) {
      setToast({
        message:
          cause instanceof Error ? cause.message : "Could not add this discipleship activity.",
        kind: "error",
      });
    } finally {
      setSavingActivityCatalog(false);
    }
  }

  async function removeDiscipleshipActivity(activity: DiscipleshipActivity) {
    if (
      !(await confirmation.confirm({
        title: "Remove this discipleship activity?",
        message: `Remove ${activity.name} from the activity list? Existing invite history will remain, with its saved activity name intact.`,
        confirmLabel: "Remove activity",
        danger: true,
      }))
    ) {
      return;
    }
    try {
      const response = await fetch(
        `/api/invite-registrations/discipleship-activities/${activity.id}`,
        { method: "DELETE" },
      );
      const data = await response.json();
      if (!response.ok) {
        throw new Error(apiErrorMessage(data, "Could not remove this discipleship activity."));
      }
      setDiscipleshipActivities((current) => current.filter((item) => item.id !== activity.id));
      if (discipleshipActivityId === String(activity.id)) setDiscipleshipActivityId("");
      setToast({ message: "Discipleship activity removed.", kind: "success" });
    } catch (cause) {
      setToast({
        message:
          cause instanceof Error ? cause.message : "Could not remove this discipleship activity.",
        kind: "error",
      });
    }
  }

  async function updateInviteRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editPerson) return;
    const form = new FormData(event.currentTarget);
    const firstName = String(form.get("firstName") ?? "").trim();
    const surname = String(form.get("surname") ?? "").trim();
    const details = Object.fromEntries(
      [
        "invitedBy",
        "facebookInfo",
        "birthday",
        "address",
        "contactNumber",
        "email",
        "contactPerson",
        "contactPersonNumber",
      ].map((key) => [key, String(form.get(key) ?? "").trim()]),
    ) as Pick<
      InviteRecord,
      | "invitedBy"
      | "facebookInfo"
      | "birthday"
      | "address"
      | "contactNumber"
      | "email"
      | "contactPerson"
      | "contactPersonNumber"
    >;
    await saveInviteName({ firstName, surname, mergeIntoId: null, details });
  }

  function startMerge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editPerson) return;
    const targetId = Number(new FormData(event.currentTarget).get("mergeIntoId"));
    const target = registrations.find((person) => person.id === targetId);
    if (!target) return;
    setPendingNameUpdate({
      firstName: target.firstName,
      surname: target.surname ?? "",
      mergeIntoId: target.id,
    });
  }

  async function saveInviteName(
    update: Omit<PendingNameUpdate, "mergeIntoId"> & {
      mergeIntoId: number | null;
      details?: Pick<
        InviteRecord,
        | "invitedBy"
        | "facebookInfo"
        | "birthday"
        | "address"
        | "contactNumber"
        | "email"
        | "contactPerson"
        | "contactPersonNumber"
      >;
    },
  ) {
    if (!editPerson) return;
    setSavingPerson(true);
    try {
      const response = await fetch(`/api/invite-registrations/${editPerson.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName: update.firstName,
          surname: update.surname,
          mergeIntoId: update.mergeIntoId,
          ...update.details,
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(apiErrorMessage(data, "Could not update the invite registration."));
      setEditPerson(null);
      setMergeMode(false);
      setPendingNameUpdate(null);
      setToast({
        message: data.merged
          ? "Duplicate invitee merged. History is now on the selected record and the duplicate record is in the recycle bin."
          : "Invite registration updated. Existing history remains linked.",
        kind: "success",
      });
      await loadRegistrations();
    } catch (cause) {
      setToast({
        message:
          cause instanceof Error ? cause.message : "Could not update the invite registration.",
        kind: "error",
      });
    } finally {
      setSavingPerson(false);
    }
  }

  function mergeTargetName(targetId: number) {
    const target = registrations.find((person) => person.id === targetId);
    return target ? fullName(target) : "the selected invitee";
  }

  async function convertToMember(person: InviteRegistration) {
    setSavingPerson(true);
    try {
      const response = await fetch(`/api/invite-registrations/${person.id}/member`, {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(apiErrorMessage(data, "Could not add this person as a member."));
      setConvertPerson(null);
      setToast({ message: "Invitee added to Members as an active member.", kind: "success" });
      await loadRegistrations();
    } catch (cause) {
      setToast({
        message: cause instanceof Error ? cause.message : "Could not add this person as a member.",
        kind: "error",
      });
    } finally {
      setSavingPerson(false);
    }
  }

  async function removeHistoryItem() {
    if (!historyPerson || !deleteHistoryItem || !permissions.delete) return;
    const item = deleteHistoryItem;
    try {
      const response = await fetch(
        `/api/invite-registrations/${historyPerson.id}/history/${item.id}`,
        {
          method: "DELETE",
        },
      );
      const data = await response.json();
      if (!response.ok)
        throw new Error(apiErrorMessage(data, "Could not remove this history record."));
      setDeleteHistoryItem(null);
      await openHistory(historyPerson);
      await loadRegistrations();
      setToast({ message: "History record moved to the recycle bin.", kind: "success" });
    } catch (cause) {
      setToast({
        message: cause instanceof Error ? cause.message : "Could not remove this history record.",
        kind: "error",
      });
    }
  }

  async function removeInvitee(entry: InviteRegistration) {
    if (!permissions.delete) return;
    const confirmed = await confirmation.confirm({
      title: "Move invitee to the recycle bin?",
      message: `Move ${fullName(entry)} and their history to the recycle bin? An admin can restore them for 30 days.`,
      confirmLabel: "Move to recycle bin",
    });
    if (!confirmed) return;
    try {
      const response = await fetch(`/api/invite-registrations/${entry.id}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not delete this invitee."));
      await loadRegistrations();
      setToast({ message: "Invitee and history moved to the recycle bin.", kind: "success" });
    } catch (cause) {
      setToast({
        message: cause instanceof Error ? cause.message : "Could not delete this invitee.",
        kind: "error",
      });
    }
  }

  async function removeGatheringInvitee(invitee: GatheringInvitee) {
    if (!permissions.delete || !gatheringReportId) return;
    const confirmed = await confirmation.confirm({
      title: "Move event registration to the recycle bin?",
      message: `Move ${[invitee.firstName, invitee.surname].filter(Boolean).join(" ")} from this event to the recycle bin? An admin can restore it for 30 days.`,
      confirmLabel: "Move to recycle bin",
    });
    if (!confirmed) return;
    const [recordType, rawId] = invitee.historyId.split("-");
    try {
      const response = await fetch(
        `/api/invite-registrations/gatherings/${gatheringReportId}?recordType=${recordType === "invite" ? "Invite" : "Member"}&recordId=${rawId}`,
        { method: "DELETE" },
      );
      const data = await response.json();
      if (!response.ok)
        throw new Error(apiErrorMessage(data, "Could not remove this registration."));
      await loadGatheringReport(gatheringReportId);
      await loadRegistrations();
      setToast({ message: "Event registration moved to the recycle bin.", kind: "success" });
    } catch (cause) {
      setToast({
        message: cause instanceof Error ? cause.message : "Could not remove this registration.",
        kind: "error",
      });
    }
  }

  const previewHasErrors = previewRows.some((row) => row.errors.length > 0);

  return (
    <main className="min-h-screen bg-stone-50 text-stone-900">
      <FeedbackToast
        message={toast.message}
        kind={toast.kind}
        onDismiss={() => setToast((current) => ({ ...current, message: "" }))}
      />
      <header className="sticky top-0 z-40 border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8">
          <Link className="flex items-center gap-3" href="/dashboard">
            <BrandLogo />
            <span>
              <span className="block text-sm font-semibold">MBC Management</span>
              <span className="block text-xs text-stone-500">Invite registrations</span>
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

      <div className="mx-auto max-w-7xl px-4 py-7 sm:px-8 sm:py-10">
        <Link href="/dashboard" className="text-sm font-medium text-blue-800 hover:underline">
          ← Back to workspace
        </Link>
        <div className="mt-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold tracking-[0.2em] text-blue-800">MEMBER CARE</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Invite registration</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-600">
              Register invitees manually or upload a Google Sheets or Excel list, then track each
              gathering invitation and personal follow-up in one history.
            </p>
          </div>
          {permissions.create && (
            <button type="button" className={buttonClass} onClick={() => setShowManualForm(true)}>
              Add registration manually
            </button>
          )}
        </div>

        <section className="mt-7 space-y-6">
          <div className="flex flex-col justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:p-6">
            <div>
              <h2 className="text-lg font-semibold">Spreadsheet import</h2>
              <p className="mt-1 text-sm text-stone-600">
                Upload and review a workbook in a focused window.
              </p>
            </div>
            {permissions.create && (
              <button
                type="button"
                className={buttonClass}
                onClick={() => setShowUploadModal(true)}
              >
                Upload invite list
              </button>
            )}
          </div>

          {showUploadModal && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-3 sm:p-6"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) setShowUploadModal(false);
              }}
            >
              <section
                role="dialog"
                aria-modal="true"
                aria-labelledby="upload-invites-title"
                className="max-h-[94vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7"
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 id="upload-invites-title" className="text-xl font-semibold">
                      Upload registration workbook
                    </h2>
                    <p className="mt-1 text-sm text-stone-600">
                      Review every row and choose the gathering before saving.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="rounded-lg px-3 py-2 text-sm text-stone-600 hover:bg-stone-100"
                    onClick={() => setShowUploadModal(false)}
                  >
                    Close
                  </button>
                </div>
                <p className="mt-2 text-sm leading-6 text-stone-600">
                  Open the template in Google Sheets, fill in the first name and surname, then
                  download it as Microsoft Excel (.xlsx). Each imported row will be added to the
                  selected gathering history.
                </p>
                <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50/60 p-4">
                  <h3 className="font-semibold text-blue-950">Sync from Google Sheets</h3>
                  <p className="mt-1 text-sm leading-5 text-blue-900">
                    Choose the gathering first. Invite rows are recorded in Invite Registration;
                    Member rows update member profiles and appear in this gathering’s registration
                    report.
                  </p>
                  <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
                    <div className="flex-1">
                      <GatheringSelect
                        gatherings={eligibleGatherings}
                        value={syncEventId}
                        onChange={setSyncEventId}
                      />
                    </div>
                    <button
                      type="button"
                      className={buttonClass}
                      disabled={!syncEventId || syncingGoogleSheets}
                      onClick={() => void syncGoogleSheets()}
                    >
                      {syncingGoogleSheets ? "Syncing…" : "Sync Google Sheets"}
                    </button>
                  </div>
                </div>
                <Link
                  href="/api/invite-registrations/template"
                  download
                  className="mt-4 inline-flex text-sm font-semibold text-blue-800 underline"
                >
                  Download registration template
                </Link>
                <label htmlFor="invite-workbook" className="mt-5 block text-sm font-medium">
                  Excel or CSV file
                </label>
                <input
                  ref={fileRef}
                  id="invite-workbook"
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className={`${inputClass} mt-2 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-blue-900`}
                  onChange={(event) => void previewFile(event.currentTarget.files?.[0])}
                />
                <p className="mt-2 text-xs leading-5 text-stone-500">
                  Supports .xlsx, .xls, and .csv files up to 5 MB. The first worksheet is used.
                </p>
                {previewRows.length > 0 && (
                  <div className="mt-5 space-y-4 rounded-xl border border-blue-100 bg-blue-50/70 p-4">
                    <div>
                      <h3 className="font-semibold text-blue-950">Import preview</h3>
                      <p className="mt-1 text-sm text-blue-900">
                        {previewRows.length} row{previewRows.length === 1 ? "" : "s"} found
                        {previewHasErrors
                          ? " · Fix the errors before importing"
                          : " · Choose the gathering to record"}
                      </p>
                      {checkingDuplicates && (
                        <p className="mt-1 text-sm font-medium text-blue-800">
                          Checking for previously uploaded invitees…
                        </p>
                      )}
                    </div>
                    <GatheringSelect
                      gatherings={eligibleGatherings}
                      value={importEventId}
                      onChange={(value) => void checkImportDuplicates(value)}
                    />
                    <div className="max-h-60 space-y-2 overflow-auto">
                      {previewRows.map((row) => (
                        <div
                          key={row.rowNumber}
                          className={`rounded-lg border bg-white px-3 py-2.5 text-sm ${row.errors.length ? "border-red-200" : "border-blue-100"}`}
                        >
                          <p className="font-medium">
                            Row {row.rowNumber}:{" "}
                            {row.record ? fullName(row.record) : "Name missing"}
                          </p>
                          {row.record && (
                            <p className="mt-1 text-xs leading-5 text-stone-600">
                              Invited by: {row.record.invitedBy || "—"} · Email:{" "}
                              {row.record.email || "—"}
                              <br />
                              Contact: {row.record.contactNumber || "—"} · Birthday:{" "}
                              {row.record.birthday || "—"}
                            </p>
                          )}
                          {row.errors.length > 0 && (
                            <ul className="mt-1 list-inside list-disc text-xs leading-5 text-red-700">
                              {row.errors.map((error) => (
                                <li key={error}>{error}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={
                        !importEventId ||
                        previewHasErrors ||
                        importing ||
                        uploading ||
                        checkingDuplicates
                      }
                      onClick={() => setConfirmImport(true)}
                      className={buttonClass}
                    >
                      {importing ? "Importing…" : "Save invite history"}
                    </button>
                  </div>
                )}
                {uploading && (
                  <p className="mt-4 text-sm text-stone-600">Checking spreadsheet rows…</p>
                )}
              </section>
            </div>
          )}

          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
              <div>
                <h2 className="text-lg font-semibold">Invitee directory</h2>
                <p className="mt-1 text-sm text-stone-600">
                  Open a person’s history to see gatherings and personal follow-ups.
                </p>
              </div>
              <label className="block w-full sm:max-w-xs">
                <span className="sr-only">Search invitees</span>
                <input
                  className={inputClass}
                  type="search"
                  placeholder="Search name, email, or inviter…"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                />
              </label>
            </div>
            <div className="mt-4 flex">
              <span className="rounded-full bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-900">
                {registrations.length} invitees
              </span>
            </div>
            {loading ? (
              <p className="py-10 text-center text-sm text-stone-500">Loading invitees…</p>
            ) : visibleRegistrations.length === 0 ? (
              <p className="py-10 text-center text-sm text-stone-500">
                {registrations.length
                  ? "No invitees match this search."
                  : "No invitees registered yet."}
              </p>
            ) : (
              <div className="mt-5 overflow-x-auto rounded-xl border border-stone-200">
                <table className="w-full min-w-[820px] border-collapse text-left text-sm">
                  <thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Invitee</th>
                      <th className="px-4 py-3 font-semibold">Invited by</th>
                      <th className="px-4 py-3 font-semibold">Contact</th>
                      <th className="px-4 py-3 font-semibold">History</th>
                      <th className="sticky right-0 bg-stone-50 px-4 py-3 text-right font-semibold">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {pageRegistrations.map((entry) => (
                      <tr
                        key={entry.id}
                        className="align-middle transition-colors hover:bg-stone-50/70"
                      >
                        <td className="px-4 py-3">
                          <div>
                            <p className="font-medium">{fullName(entry)}</p>
                            <p className="mt-1 text-xs text-stone-500">
                              {entry.birthday || "No birthday recorded"}
                            </p>
                          </div>
                        </td>
                        <td className="px-4 py-3">{entry.invitedBy || "—"}</td>
                        <td className="px-4 py-3">
                          <p>{entry.contactNumber || "No number"}</p>
                          <p className="mt-1 text-xs text-stone-500">{entry.email || "No email"}</p>
                        </td>
                        <td className="px-4 py-3">{entry.historyCount} activities</td>
                        <td className="sticky right-0 bg-white px-4 py-3 text-right">
                          <div className="flex flex-wrap justify-end gap-2">
                            {permissions.update && (
                              <TableAction
                                label="Edit record"
                                icon="edit"
                                tone="neutral"
                                onClick={() => {
                                  setMergeMode(false);
                                  setEditPerson(entry);
                                }}
                              />
                            )}
                            {permissions.update && permissions.delete && (
                              <TableAction
                                label="Merge records"
                                icon="merge"
                                tone="amber"
                                onClick={() => {
                                  setMergeMode(true);
                                  setEditPerson(entry);
                                }}
                              />
                            )}
                            <TableAction
                              label={`View history (${entry.historyCount} activities)`}
                              icon="history"
                              tone="blue"
                              onClick={() => void openHistory(entry)}
                            />
                            {entry.memberId && permissions.create ? (
                              <TableAction
                                icon="member"
                                label="View member record"
                                href={`/members/${entry.memberId}`}
                                tone="green"
                              />
                            ) : !entry.memberId && permissions.create ? (
                              <TableAction
                                label="Add as member"
                                icon="member"
                                tone="green"
                                disabled={!entry.surname}
                                onClick={() => setConvertPerson(entry)}
                              />
                            ) : null}
                            {permissions.delete && (
                              <TableAction
                                label="Delete invitee and history"
                                icon="delete"
                                tone="red"
                                onClick={() => void removeInvitee(entry)}
                              />
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {!loading && visibleRegistrations.length > 0 && (
              <div className="hidden">
                {pageRegistrations.map((entry) => (
                  <article
                    key={entry.id}
                    className="rounded-xl border border-stone-200 bg-white p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="break-words font-semibold">{fullName(entry)}</h3>
                        <p className="mt-1 text-xs text-stone-500">
                          {entry.birthday || "No birthday recorded"}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col gap-2">
                        <button
                          className="rounded-lg border border-stone-200 px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
                          type="button"
                          onClick={() => setEditPerson(entry)}
                        >
                          Edit record
                        </button>
                        <button
                          className="rounded-lg border border-blue-200 px-3 py-2 text-sm font-medium text-blue-900 hover:bg-blue-50"
                          type="button"
                          onClick={() => void openHistory(entry)}
                        >
                          History ({entry.historyCount})
                        </button>
                        {entry.memberId ? (
                          <Link
                            className="rounded-lg border border-emerald-200 px-3 py-2 text-center text-sm font-medium text-emerald-900 hover:bg-emerald-50"
                            href={`/members/${entry.memberId}`}
                          >
                            View member
                          </Link>
                        ) : (
                          <button
                            className="rounded-lg border border-emerald-200 px-3 py-2 text-sm font-medium text-emerald-900 hover:bg-emerald-50 disabled:opacity-50"
                            type="button"
                            disabled={!entry.surname}
                            onClick={() => setConvertPerson(entry)}
                          >
                            Add as member
                          </button>
                        )}
                      </div>
                    </div>
                    <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-3 text-sm">
                      <div className="min-w-0">
                        <dt className="text-xs text-stone-500">Invited by</dt>
                        <dd className="mt-0.5 break-words">{entry.invitedBy || "—"}</dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-xs text-stone-500">Contact number</dt>
                        <dd className="mt-0.5 break-all">{entry.contactNumber || "—"}</dd>
                      </div>
                      <div className="col-span-2 min-w-0">
                        <dt className="text-xs text-stone-500">Email</dt>
                        <dd className="mt-0.5 break-all">{entry.email || "—"}</dd>
                      </div>
                    </dl>
                  </article>
                ))}
              </div>
            )}
            <p className="mt-3 text-xs text-stone-500">
              Showing {visibleRegistrations.length} of {registrations.length} invitees.
            </p>
            {!loading && visibleRegistrations.length > 0 && (
              <Pagination
                currentPage={currentPage}
                totalItems={visibleRegistrations.length}
                onPageChange={setPage}
                itemLabel="invitees"
              />
            )}
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <h2 className="text-lg font-semibold">Invitees by event</h2>
                <p className="mt-1 max-w-2xl text-sm leading-6 text-stone-600">
                  Review registrations for an event and sort them by event date or name. This list
                  shows who was invited; it does not confirm attendance.
                </p>
              </div>
              <div className="grid w-full gap-3 sm:max-w-5xl sm:grid-cols-[minmax(0,1fr)_150px_150px_150px]">
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-stone-600">Event</span>
                  <SearchableSelect
                    options={eligibleGatherings.map((gathering) => ({
                      value: String(gathering.id),
                      label: `${gathering.title} · ${gathering.startsAt.slice(0, 10)} · ${gathering.status}`,
                    }))}
                    value={gatheringReportId}
                    onChange={(value) => {
                      setGatheringPage(1);
                      void loadGatheringReport(value);
                    }}
                    placeholder="Search events..."
                    inputClassName={inputClass}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-stone-600">Show</span>
                  <select
                    className={inputClass}
                    value={gatheringRecordFilter}
                    onChange={(event) => {
                      setGatheringRecordFilter(event.target.value as "all" | "Member" | "Invite");
                      setGatheringPage(1);
                    }}
                  >
                    <option value="all">Members and invites</option>
                    <option value="Member">Members</option>
                    <option value="Invite">Invites</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-stone-600">Sort by</span>
                  <select
                    className={inputClass}
                    value={gatheringReportSort}
                    onChange={(event) => {
                      const sort = event.target.value as "date" | "name";
                      setGatheringReportSort(sort);
                      setGatheringPage(1);
                      if (gatheringReportId) void loadGatheringReport(gatheringReportId, sort);
                    }}
                  >
                    <option value="date">Event date</option>
                    <option value="name">Invitee name</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-stone-600">Order</span>
                  <select
                    className={inputClass}
                    value={gatheringReportDirection}
                    onChange={(event) => {
                      const direction = event.target.value as "asc" | "desc";
                      setGatheringReportDirection(direction);
                      if (gatheringReportId)
                        void loadGatheringReport(gatheringReportId, gatheringReportSort, direction);
                    }}
                  >
                    <option value="desc">
                      {gatheringReportSort === "date" ? "Newest first" : "Z to A"}
                    </option>
                    <option value="asc">
                      {gatheringReportSort === "date" ? "Oldest first" : "A to Z"}
                    </option>
                  </select>
                </label>
              </div>
            </div>
            {gatheringReportId &&
              (loadingGatheringReport ? (
                <p className="py-8 text-center text-sm text-stone-500">Loading invitees…</p>
              ) : visibleGatheringInvitees.length === 0 ? (
                <p className="py-8 text-center text-sm text-stone-500">
                  No registrations match this event and filter.
                </p>
              ) : (
                <>
                  <div
                    className="mt-4 flex flex-wrap gap-2"
                    aria-label="Gathering registration totals"
                  >
                    <span className="rounded-full bg-blue-50 px-3 py-1.5 text-sm font-medium text-blue-900">
                      {gatheringInviteCount} invites
                    </span>
                    <span className="rounded-full bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-900">
                      {gatheringMemberCount} members
                    </span>
                    <span className="rounded-full bg-stone-100 px-3 py-1.5 text-sm font-medium text-stone-700">
                      {visibleGatheringInvitees.length} shown registrations
                    </span>
                  </div>
                  <label className="mt-4 block max-w-md">
                    <span className="mb-1 block text-xs font-medium text-stone-600">
                      Search registration list
                    </span>
                    <input
                      className={inputClass}
                      value={gatheringSearch}
                      onChange={(event) => {
                        setGatheringPage(1);
                        setGatheringSearch(event.target.value);
                      }}
                      placeholder="Search name, contact, or record type..."
                    />
                  </label>
                  <div className="mt-5 overflow-x-auto rounded-xl border border-stone-200">
                    <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                      <thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Invitee</th>
                          <th className="px-4 py-3 font-semibold">Record type</th>
                          <th className="px-4 py-3 font-semibold">Invited by</th>
                          <th className="px-4 py-3 font-semibold">Contact</th>
                          <th className="px-4 py-3 font-semibold">Event date</th>
                          {permissions.delete && (
                            <th className="px-4 py-3 text-right font-semibold">Action</th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {pageGatheringInvitees.map((invitee) => (
                          <tr key={invitee.historyId}>
                            <td className="px-4 py-3 font-medium">
                              {[invitee.firstName, invitee.surname].filter(Boolean).join(" ")}
                            </td>
                            <td className="px-4 py-3">{invitee.recordType}</td>
                            <td className="px-4 py-3">{invitee.invitedBy || "—"}</td>
                            <td className="px-4 py-3">
                              {invitee.contactNumber || invitee.email || "—"}
                            </td>
                            <td className="px-4 py-3">
                              {invitee.gatheringDate || "Date not recorded"}
                            </td>
                            {permissions.delete && (
                              <td className="px-4 py-3 text-right">
                                <TableAction
                                  label="Remove from event"
                                  icon="delete"
                                  tone="red"
                                  onClick={() => void removeGatheringInvitee(invitee)}
                                />
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <Pagination
                    currentPage={gatheringCurrentPage}
                    totalItems={visibleGatheringInvitees.length}
                    onPageChange={setGatheringPage}
                    itemLabel="event invitees"
                  />
                </>
              ))}
          </div>
        </section>
      </div>

      {showManualForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-3 sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !savingManual) setShowManualForm(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="manual-registration-title"
            className="max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="manual-registration-title" className="text-xl font-semibold">
                  Manual invite registration
                </h2>
                <p className="mt-1 text-sm text-stone-600">
                  Save the person and the first gathering or follow-up in one step.
                </p>
              </div>
              <button
                type="button"
                className="rounded-lg px-3 py-2 text-sm text-stone-600 hover:bg-stone-100"
                onClick={() => setShowManualForm(false)}
              >
                Close
              </button>
            </div>
            <form className="mt-6 space-y-6" onSubmit={(event) => void registerManually(event)}>
              <div>
                <h3 className="mb-3 font-semibold">Person details</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="First name" name="firstName" required />
                  <Field label="Surname" name="surname" />
                  <Field label="Invited by" name="invitedBy" />
                  <Field label="Facebook link or name" name="facebookInfo" url />
                  <Field label="Birthday" name="birthday" type="date" />
                  <Field label="Contact number" name="contactNumber" />
                  <Field label="Email" name="email" type="email" />
                  <Field label="Contact person" name="contactPerson" />
                  <Field label="Contact person number" name="contactPersonNumber" />
                  <Field label="Address" name="address" wide />
                </div>
              </div>

              <div className="rounded-xl bg-stone-50 p-4 sm:p-5">
                <h3 className="font-semibold">Initial invite or follow-up</h3>
                <label className="mt-3 block">
                  <span className="mb-1.5 block text-sm font-medium text-stone-700">
                    Record type
                  </span>
                  <select
                    className={inputClass}
                    name="activityType"
                    value={activityType}
                    onChange={(event) => setActivityType(event.target.value as ActivityType)}
                  >
                    <option value="event_invitation">Upcoming event</option>
                    <option value="discipleship">Discipleship</option>
                  </select>
                </label>
                {activityType === "event_invitation" ? (
                  <div className="mt-3">
                    <GatheringSelect
                      gatherings={eligibleGatherings}
                      value={activityEventId}
                      onChange={setActivityEventId}
                    />
                  </div>
                ) : (
                  <div className="mt-3 grid gap-4 sm:grid-cols-2">
                    <label className="block sm:col-span-2">
                      <span className="mb-1.5 block text-sm font-medium text-stone-700">
                        Discipleship activity *
                      </span>
                      <SearchableSelect
                        options={discipleshipActivities.map((activity) => ({
                          value: String(activity.id),
                          label: activity.name,
                        }))}
                        value={discipleshipActivityId}
                        onChange={setDiscipleshipActivityId}
                        placeholder="Search discipleship activities..."
                        inputClassName={inputClass}
                      />
                      {discipleshipActivities.length === 0 && (
                        <p className="mt-2 text-sm text-amber-800">
                          No discipleship activities are set up yet. Add an activity to make it
                          selectable.
                        </p>
                      )}
                      <button
                        className="mt-2 text-sm font-semibold text-blue-900 hover:underline"
                        onClick={() => setShowActivityManager(true)}
                        type="button"
                      >
                        Add or manage activities
                      </button>
                    </label>
                    <label className="block">
                      <span className="mb-1.5 block text-sm font-medium text-stone-700">
                        Activity date
                      </span>
                      <input
                        className={inputClass}
                        name="activityDate"
                        type="date"
                        value={activityDate}
                        onChange={(event) => setActivityDate(event.target.value)}
                      />
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="mb-1.5 block text-sm font-medium text-stone-700">
                        Notes (e.g. interested in baptism)
                      </span>
                      <textarea className={inputClass} name="notes" rows={3} />
                    </label>
                  </div>
                )}
              </div>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  className="min-h-10 rounded-xl border border-stone-200 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
                  onClick={() => setShowManualForm(false)}
                >
                  Cancel
                </button>
                <button className={buttonClass} type="submit" disabled={savingManual}>
                  {savingManual ? "Saving…" : "Save invite registration"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {editPerson && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-3 sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !savingPerson) {
              setEditPerson(null);
              setMergeMode(false);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-invitee-title"
            className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl sm:p-7"
          >
            <h2 id="edit-invitee-title" className="text-xl font-semibold">
              {mergeMode ? "Merge duplicate invitees" : "Edit invite registration"}
            </h2>
            <p className="mt-1 text-sm text-stone-600">
              {mergeMode
                ? "Choose the record to keep. The selected invitee’s history will be combined with it."
                : "Update this person’s registration details. Their invite history remains connected. Use Merge records if two entries belong to the same person."}
            </p>
            <form
              className="mt-5 space-y-4"
              onSubmit={(event) => (mergeMode ? startMerge(event) : void updateInviteRecord(event))}
            >
              {!mergeMode && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="First name"
                    name="firstName"
                    required
                    defaultValue={editPerson.firstName}
                  />
                  <Field label="Surname" name="surname" defaultValue={editPerson.surname} />
                  <Field label="Invited by" name="invitedBy" defaultValue={editPerson.invitedBy} />
                  <Field
                    label="Facebook link or name"
                    name="facebookInfo"
                    url
                    defaultValue={editPerson.facebookInfo}
                  />
                  <Field
                    label="Birthday"
                    name="birthday"
                    type="date"
                    defaultValue={editPerson.birthday}
                  />
                  <Field
                    label="Contact number"
                    name="contactNumber"
                    defaultValue={editPerson.contactNumber}
                  />
                  <Field label="Email" name="email" type="email" defaultValue={editPerson.email} />
                  <Field
                    label="Contact person"
                    name="contactPerson"
                    defaultValue={editPerson.contactPerson}
                  />
                  <Field
                    label="Contact person number"
                    name="contactPersonNumber"
                    defaultValue={editPerson.contactPersonNumber}
                  />
                  <Field label="Address" name="address" wide defaultValue={editPerson.address} />
                </div>
              )}
              {mergeMode && (
                <label className="block">
                  <span className="mb-1.5 block text-sm font-medium text-stone-700">
                    Keep this record *
                  </span>
                  <select className={inputClass} name="mergeIntoId" required defaultValue="">
                    <option value="" disabled>
                      Choose the existing person
                    </option>
                    {registrations
                      .filter((person) => person.id !== editPerson.id)
                      .map((person) => (
                        <option key={person.id} value={person.id}>
                          {fullName(person)} · {person.historyCount} history records
                        </option>
                      ))}
                  </select>
                </label>
              )}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  className="min-h-10 rounded-xl border border-stone-200 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
                  onClick={() => {
                    setEditPerson(null);
                    setMergeMode(false);
                  }}
                >
                  Cancel
                </button>
                <button className={buttonClass} type="submit" disabled={savingPerson}>
                  {savingPerson
                    ? mergeMode
                      ? "Preparing merge…"
                      : "Saving…"
                    : mergeMode
                      ? "Continue to confirmation"
                      : "Save changes"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {pendingNameUpdate && editPerson && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-stone-950/50 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !savingPerson) {
              setPendingNameUpdate(null);
            }
          }}
        >
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-invite-merge-title"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
          >
            <span className="grid size-10 place-items-center rounded-full bg-amber-50 font-semibold text-amber-900">
              !
            </span>
            <h2 id="confirm-invite-merge-title" className="mt-4 text-lg font-semibold">
              Merge duplicate invitee?
            </h2>
            <p className="mt-2 text-sm leading-6 text-stone-600">
              {fullName(editPerson)} will be removed. Its history will move to{" "}
              {mergeTargetName(pendingNameUpdate.mergeIntoId)}, and repeated invitations for the
              same gathering and date will be kept only once. The retained record’s name will be
              updated to {`${pendingNameUpdate.firstName} ${pendingNameUpdate.surname}`.trim()}.
            </p>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                className="min-h-10 rounded-xl border border-stone-200 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
                onClick={() => setPendingNameUpdate(null)}
              >
                Go back
              </button>
              <button
                type="button"
                className={buttonClass}
                disabled={savingPerson}
                onClick={() => void saveInviteName(pendingNameUpdate)}
              >
                {savingPerson ? "Merging…" : "Confirm merge"}
              </button>
            </div>
          </section>
        </div>
      )}

      {convertPerson && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-3 sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !savingPerson) setConvertPerson(null);
          }}
        >
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="convert-invitee-title"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
          >
            <span className="grid size-10 place-items-center rounded-full bg-emerald-50 font-semibold text-emerald-900">
              ✓
            </span>
            <h2 id="convert-invitee-title" className="mt-4 text-lg font-semibold">
              Add {fullName(convertPerson)} as a member?
            </h2>
            <p className="mt-2 text-sm leading-6 text-stone-600">
              This creates an active member record using the invitee’s saved contact details. Their
              invite history will remain connected to this record. Make sure this person has joined
              the church and the surname is correct.
            </p>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                className="min-h-10 rounded-xl border border-stone-200 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
                onClick={() => setConvertPerson(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={buttonClass}
                disabled={savingPerson}
                onClick={() => void convertToMember(convertPerson)}
              >
                {savingPerson ? "Adding…" : "Create member record"}
              </button>
            </div>
          </section>
        </div>
      )}

      {historyPerson && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-3 sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !savingActivity) {
              setHistoryPerson(null);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="invite-history-title"
            className="max-h-[94vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold tracking-[0.18em] text-blue-800">
                  INVITEE HISTORY
                </p>
                <h2 id="invite-history-title" className="mt-1 text-xl font-semibold">
                  {fullName(historyPerson)}
                </h2>
                <p className="mt-1 text-sm text-stone-600">
                  Gathering invitations and personal follow-ups are recorded here.
                </p>
              </div>
              <button
                type="button"
                className="rounded-lg px-3 py-2 text-sm text-stone-600 hover:bg-stone-100"
                onClick={() => setHistoryPerson(null)}
              >
                Close
              </button>
            </div>

            {permissions.create && (
              <div className="mt-5 rounded-xl border border-stone-200 p-4">
                <h3 className="font-semibold">Add to history</h3>
                <form className="mt-3 space-y-3" onSubmit={(event) => void saveHistory(event)}>
                  <select
                    className={inputClass}
                    name="activityType"
                    value={activityType}
                    onChange={(event) => setActivityType(event.target.value as ActivityType)}
                  >
                    <option value="event_invitation">Upcoming event</option>
                    <option value="discipleship">Discipleship</option>
                  </select>
                  {activityType === "event_invitation" ? (
                    <GatheringSelect
                      gatherings={eligibleGatherings}
                      value={activityEventId}
                      onChange={setActivityEventId}
                    />
                  ) : (
                    <>
                      <label className="block">
                        <span className="mb-1.5 block text-sm font-medium text-stone-700">
                          Discipleship activity *
                        </span>
                        <SearchableSelect
                          options={discipleshipActivities.map((activity) => ({
                            value: String(activity.id),
                            label: activity.name,
                          }))}
                          value={discipleshipActivityId}
                          onChange={setDiscipleshipActivityId}
                          placeholder="Search discipleship activities..."
                          inputClassName={inputClass}
                        />
                        {discipleshipActivities.length === 0 && (
                          <p className="mt-2 text-sm text-amber-800">
                            No discipleship activities are set up yet. Add an activity to make it
                            selectable.
                          </p>
                        )}
                        <button
                          className="mt-2 text-sm font-semibold text-blue-900 hover:underline"
                          onClick={() => setShowActivityManager(true)}
                          type="button"
                        >
                          Add or manage activities
                        </button>
                      </label>
                      <label className="block">
                        <span className="mb-1.5 block text-sm font-medium text-stone-700">
                          Activity date
                        </span>
                        <input
                          className={inputClass}
                          name="activityDate"
                          type="date"
                          value={activityDate}
                          onChange={(event) => setActivityDate(event.target.value)}
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1.5 block text-sm font-medium text-stone-700">
                          Notes (e.g. interested in baptism)
                        </span>
                        <textarea className={inputClass} name="notes" rows={3} />
                      </label>
                    </>
                  )}
                  <div className="flex justify-end">
                    <button className={buttonClass} type="submit" disabled={savingActivity}>
                      {savingActivity ? "Saving…" : "Save history entry"}
                    </button>
                  </div>
                </form>
              </div>
            )}

            <div className="mt-6">
              <h3 className="font-semibold">History</h3>
              {historyLoading ? (
                <p className="py-6 text-sm text-stone-500">Loading history…</p>
              ) : history.length === 0 ? (
                <p className="py-6 text-sm text-stone-500">No history has been recorded.</p>
              ) : (
                <>
                  <ol className="mt-3 space-y-3">
                    {history.slice(0, showAllInviteHistory ? undefined : 5).map((item) => (
                      <li key={item.id} className="rounded-xl border border-stone-200 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold">{item.activityName}</p>
                            <p className="mt-1 text-xs text-stone-500">
                              {item.activityType === "event_invitation"
                                ? "Upcoming event"
                                : item.activityType === "personal_follow_up"
                                  ? "Personal follow-up"
                                  : "Discipleship"}
                              {item.activityDate ? ` · ${item.activityDate}` : ""}
                            </p>
                          </div>
                          <div className="flex items-start gap-2">
                            <span className="text-xs text-stone-500">
                              {item.createdAt} · {item.createdByName}
                            </span>
                            {role === "admin" && permissions.delete && (
                              <button
                                type="button"
                                className="rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-800 hover:bg-red-50"
                                onClick={() => setDeleteHistoryItem(item)}
                              >
                                Move to bin
                              </button>
                            )}
                          </div>
                        </div>
                        {item.notes && (
                          <p className="mt-3 whitespace-pre-wrap text-sm text-stone-700">
                            {item.notes}
                          </p>
                        )}
                      </li>
                    ))}
                  </ol>
                  {history.length > 5 && (
                    <button
                      type="button"
                      className="mt-4 text-sm font-medium text-emerald-800 hover:underline"
                      onClick={() => setShowAllInviteHistory((shown) => !shown)}
                    >
                      {showAllInviteHistory ? "Show fewer" : `See more (${history.length - 5})`}
                    </button>
                  )}
                </>
              )}
            </div>
          </section>
        </div>
      )}

      {showActivityManager && permissions.create && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-stone-950/55 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !savingActivityCatalog) {
              setShowActivityManager(false);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="discipleship-activities-title"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="discipleship-activities-title" className="text-xl font-semibold">
                  Discipleship activities
                </h2>
                <p className="mt-1 text-sm text-stone-600">
                  Add reusable activity names for invitee history.
                </p>
              </div>
              <button
                className="rounded-lg px-3 py-2 text-sm text-stone-600 hover:bg-stone-100"
                disabled={savingActivityCatalog}
                onClick={() => setShowActivityManager(false)}
                type="button"
              >
                Close
              </button>
            </div>
            <form
              className="mt-5 flex flex-col gap-3 sm:flex-row"
              onSubmit={createDiscipleshipActivity}
            >
              <label className="min-w-0 flex-1">
                <span className="mb-1.5 block text-sm font-medium text-stone-700">
                  New activity name
                </span>
                <input
                  autoCapitalize="characters"
                  className={inputClass}
                  maxLength={200}
                  name="name"
                  placeholder="e.g. Bible study"
                  required
                />
              </label>
              <button
                className={`${buttonClass} self-end`}
                disabled={savingActivityCatalog}
                type="submit"
              >
                {savingActivityCatalog ? "Adding…" : "Add activity"}
              </button>
            </form>
            <div className="mt-6">
              <h3 className="text-sm font-semibold">Available activities</h3>
              {discipleshipActivities.length ? (
                <ul className="mt-2 divide-y divide-stone-100 rounded-xl border border-stone-200">
                  {discipleshipActivities.map((activity) => (
                    <li
                      className="flex items-center justify-between gap-3 px-3 py-2.5"
                      key={activity.id}
                    >
                      <span className="text-sm font-medium">{activity.name}</span>
                      {role === "admin" && permissions.delete && (
                        <button
                          className="shrink-0 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-800 hover:bg-red-50"
                          onClick={() => void removeDiscipleshipActivity(activity)}
                          type="button"
                        >
                          Remove
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 rounded-xl bg-stone-50 px-3 py-4 text-sm text-stone-500">
                  No discipleship activities yet. Add one above to use it in the history form.
                </p>
              )}
              {role !== "admin" && (
                <p className="mt-2 text-xs text-stone-500">
                  Only administrators can remove activities.
                </p>
              )}
            </div>
          </section>
        </div>
      )}

      {deleteHistoryItem && permissions.delete && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-stone-950/50 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setDeleteHistoryItem(null);
          }}
        >
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="remove-history-title"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
          >
            <span className="grid size-10 place-items-center rounded-full bg-red-50 font-semibold text-red-800">
              !
            </span>
            <h2 id="remove-history-title" className="mt-4 text-lg font-semibold">
              Move this history record to the recycle bin?
            </h2>
            <p className="mt-2 text-sm leading-6 text-stone-600">
              This history entry will be recoverable by an admin for 30 days.
            </p>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                className="min-h-10 rounded-xl border border-stone-200 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
                onClick={() => setDeleteHistoryItem(null)}
              >
                Keep history
              </button>
              <button
                type="button"
                className="min-h-10 rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800"
                onClick={() => void removeHistoryItem()}
              >
                Move to recycle bin
              </button>
            </div>
          </section>
        </div>
      )}

      {confirmImport && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-stone-950/50 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !importing) setConfirmImport(false);
          }}
        >
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-invite-import-title"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
          >
            <span className="grid size-10 place-items-center rounded-full bg-blue-50 font-semibold text-blue-900">
              i
            </span>
            <h2 id="confirm-invite-import-title" className="mt-4 text-lg font-semibold">
              Save these invite records?
            </h2>
            <p className="mt-2 text-sm leading-6 text-stone-600">
              This will add {previewRows.length} invite history entr
              {previewRows.length === 1 ? "y" : "ies"}
              {gatherings.find((item) => String(item.id) === importEventId)
                ? ` for ${gatherings.find((item) => String(item.id) === importEventId)?.title}`
                : ""}
              . Their attendance will remain unconfirmed. You can update each person after the
              gathering; saving an invite does not mean they attended.
            </p>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                className="min-h-10 rounded-xl border border-stone-200 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
                onClick={() => setConfirmImport(false)}
              >
                Review file
              </button>
              <button
                type="button"
                disabled={importing}
                className={buttonClass}
                onClick={() => void importRows()}
              >
                {importing ? "Saving…" : "Confirm and save"}
              </button>
            </div>
          </section>
        </div>
      )}
      {confirmation.dialog}
    </main>
  );
}
