"use client";

import Link from "next/link";
import { PhotoCaptureActions } from "@/app/components/photo-capture-actions";
import { PhotoPreview } from "@/app/components/photo-preview";
import { TableAction } from "@/app/components/table-action";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { BrandLogo } from "@/app/components/brand-logo";
import { FeedbackToast, useConfirmDialog } from "@/app/components/feedback";
import { LogoutButton } from "@/app/dashboard/logout-button";
import { apiErrorMessage } from "@/lib/client/api-error";
import { uppercaseText } from "@/lib/text-format";
import type { Role } from "@/lib/domain";
import type { ModuleActionAccess } from "@/lib/server/module-access";
import { Pagination, TABLE_PAGE_SIZE } from "@/app/components/pagination";

type Center = { id: number; name: string };
type Student = {
  id: number;
  firstName: string;
  lastName: string;
  birthday: string | null;
  centerId: number;
  centerName: string;
  contactPerson: string;
  contactNumber: string;
  profileImageUrl: string | null;
  isActive: boolean;
};

const inputClass =
  "min-h-11 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm text-stone-900 outline-none placeholder:text-stone-400";

function studentName(student: Student) {
  return `${student.firstName} ${student.lastName}`;
}

function normalizeCenterName(name: string) {
  return uppercaseText(name).trim().replace(/\s+/g, " ");
}

function displayBirthday(birthday: string | null) {
  if (!birthday) return "Not recorded";
  return new Intl.DateTimeFormat("en-PH", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(`${birthday}T12:00:00+08:00`));
}

export function SundaySchoolStudentsWorkspace({
  displayName,
  role,
  permissions,
}: {
  displayName: string;
  role: Role;
  permissions: ModuleActionAccess;
}) {
  const [centers, setCenters] = useState<Center[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [search, setSearch] = useState("");
  const [centerFilter, setCenterFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [showEnrollment, setShowEnrollment] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [syncingSheet, setSyncingSheet] = useState(false);
  const [showCenterForm, setShowCenterForm] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [updatingStudent, setUpdatingStudent] = useState(false);
  const [deletingStudentId, setDeletingStudentId] = useState<number | null>(null);
  const [uploadingPhotoId, setUploadingPhotoId] = useState<number | null>(null);
  const [photoStudent, setPhotoStudent] = useState<Student | null>(null);
  const [addingCenter, setAddingCenter] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const { confirm, dialog: confirmDialog } = useConfirmDialog();

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/sunday-school", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok)
        throw new Error(apiErrorMessage(data, "Could not load Sunday School students."));
      setCenters(data.centers as Center[]);
      setStudents(data.students as Student[]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load Sunday School students.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Load the protected student directory when this page opens.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadDirectory();
  }, [loadDirectory]);

  const visibleStudents = useMemo(
    () =>
      students.filter((student) => {
        const matchesSearch =
          `${student.firstName} ${student.lastName} ${student.centerName} ${student.contactPerson}`
            .toLowerCase()
            .includes(search.toLowerCase());
        const matchesCenter = centerFilter === "all" || String(student.centerId) === centerFilter;
        return matchesSearch && matchesCenter;
      }),
    [centerFilter, search, students],
  );
  const currentPage = Math.min(
    page,
    Math.max(1, Math.ceil(visibleStudents.length / TABLE_PAGE_SIZE)),
  );
  const pageStudents = visibleStudents.slice(
    (currentPage - 1) * TABLE_PAGE_SIZE,
    currentPage * TABLE_PAGE_SIZE,
  );

  async function enrollStudent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/sunday-school", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName: form.get("firstName"),
          lastName: form.get("lastName"),
          birthday: form.get("birthday") || null,
          centerId: Number(form.get("centerId")),
          contactPerson: form.get("contactPerson"),
          contactNumber: form.get("contactNumber"),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not enroll student."));
      formElement.reset();
      setShowEnrollment(false);
      setNotice("Student enrolled successfully.");
      await loadDirectory();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not enroll student.");
    } finally {
      setSaving(false);
    }
  }

  function downloadEnrollmentTemplate() {
    const content = [
      "First name,Last name,Center,Birthday,Contact person,Contact number",
      "JANE,DOE,EMMAUS,2015-01-15,MARY DOE,09123456789",
    ].join("\r\n");
    const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "sunday-school-enrollment-template.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function importStudents(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!importFile) {
      setError("Choose an Excel or CSV file to upload.");
      return;
    }

    setImporting(true);
    setError("");
    try {
      const formData = new FormData();
      formData.set("file", importFile);
      const response = await fetch("/api/sunday-school/import", {
        method: "POST",
        body: formData,
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(apiErrorMessage(data, "Could not import Sunday School enrollments."));
      }
      setShowImport(false);
      setImportFile(null);
      setNotice(`${data.imported} students were enrolled successfully.`);
      await loadDirectory();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not import Sunday School enrollments.",
      );
    } finally {
      setImporting(false);
    }
  }

  async function syncGoogleSheet() {
    if (
      !(await confirm({
        title: "Sync Sunday School enrollments?",
        message:
          "This will read the connected Google Sheet, add new students, and update matching students’ details. Review the selected sheet before continuing.",
        confirmLabel: "Sync enrollments",
      }))
    ) {
      return;
    }
    setSyncingSheet(true);
    setError("");
    try {
      const response = await fetch("/api/sunday-school/sync-google-sheet", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not sync the Google Sheet."));
      setShowImport(false);
      setNotice(
        `Sync complete: ${data.imported} enrolled, ${data.updated} updated, ${data.skipped} unchanged rows skipped.`,
      );
      await loadDirectory();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sync the Google Sheet.");
    } finally {
      setSyncingSheet(false);
    }
  }

  async function addCenter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const name = normalizeCenterName(String(form.get("centerName") ?? ""));
    if (name.length < 2) {
      setError("Enter a center name with at least 2 characters.");
      return;
    }
    if (name.length > 120) {
      setError("Center names can contain up to 120 characters.");
      return;
    }
    if (centers.some((center) => normalizeCenterName(center.name) === name)) {
      setError("A center with that name already exists. Choose a different name.");
      return;
    }
    setAddingCenter(true);
    setError("");
    try {
      const response = await fetch("/api/sunday-school/centers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not add center."));
      setCenters((current) =>
        [...current, data.center].sort((a, b) => a.name.localeCompare(b.name)),
      );
      setShowCenterForm(false);
      setNotice("Center added successfully.");
      formElement.reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not add center.");
    } finally {
      setAddingCenter(false);
    }
  }

  async function updateStudent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingStudent) return;
    const form = new FormData(event.currentTarget);
    setUpdatingStudent(true);
    setError("");
    try {
      const response = await fetch(`/api/sunday-school/students/${editingStudent.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName: form.get("firstName"),
          lastName: form.get("lastName"),
          birthday: form.get("birthday") || null,
          centerId: Number(form.get("centerId")),
          contactPerson: form.get("contactPerson"),
          contactNumber: form.get("contactNumber"),
          isActive: form.get("status") === "active",
        }),
      });
      const data = response.status === 204 ? null : await response.json();
      if (!response.ok) {
        throw new Error(apiErrorMessage(data, "Could not update student details."));
      }
      setEditingStudent(null);
      setNotice("Student details updated successfully.");
      await loadDirectory();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update student details.");
    } finally {
      setUpdatingStudent(false);
    }
  }

  async function deleteStudent(student: Student) {
    const approved = await confirm({
      title: "Move this student to the recycle bin?",
      message: `Move ${studentName(student)} to the recycle bin? An admin can restore the student and attendance history for 30 days.`,
      confirmLabel: "Move to recycle bin",
      danger: true,
    });
    if (!approved) return;

    setDeletingStudentId(student.id);
    setError("");
    try {
      const response = await fetch(`/api/sunday-school/students/${student.id}`, {
        method: "DELETE",
      });
      const data = response.status === 204 ? null : await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not delete student."));
      setNotice(`${studentName(student)} moved to the recycle bin.`);
      await loadDirectory();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete student.");
    } finally {
      setDeletingStudentId(null);
    }
  }

  async function uploadStudentPhoto(student: Student, file: File | undefined) {
    if (!file) return;
    setUploadingPhotoId(student.id);
    setError("");
    try {
      const body = new FormData();
      body.set("photo", file);
      const response = await fetch(`/api/sunday-school/students/${student.id}/photo`, {
        method: "POST",
        body,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not upload student photo."));
      setNotice(`Photo updated for ${studentName(student)}.`);
      await loadDirectory();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not upload student photo.");
    } finally {
      setUploadingPhotoId(null);
    }
  }

  const activeCount = students.filter((student) => student.isActive).length;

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

      <div className="mx-auto max-w-7xl px-5 py-7 sm:px-8 sm:py-9">
        <Link
          href="/sunday-school"
          className="text-sm font-medium text-emerald-800 hover:underline"
        >
          ← Back to attendance
        </Link>
        <div className="mt-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-800">
              Children&apos;s ministry
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              Students &amp; enrollment
            </h1>
            <p className="mt-2 text-sm text-stone-500">
              Keep student, center, and guardian contact information together.
            </p>
          </div>
          {permissions.create && (
            <div className="flex flex-wrap gap-2">
              <button
                className="rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-900 hover:bg-emerald-50"
                onClick={() => setShowImport(true)}
                type="button"
              >
                Upload student list
              </button>
              <button
                className="rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-900 hover:bg-emerald-50"
                onClick={() => setShowCenterForm(true)}
                type="button"
              >
                Add center
              </button>
              <button
                className="rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white"
                onClick={() => setShowEnrollment((open) => !open)}
                type="button"
              >
                {showEnrollment ? "Close form" : "Enroll student"}
              </button>
            </div>
          )}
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
          <div className="flex flex-wrap gap-2">
            <span className="rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900">
              {activeCount} active students
            </span>
            <span className="rounded-full bg-stone-100 px-3 py-1.5 text-xs font-semibold text-stone-700">
              {centers.length} active centers
            </span>
          </div>

          {showEnrollment && (
            <form className="mt-5 rounded-2xl bg-stone-50 p-4 sm:p-5" onSubmit={enrollStudent}>
              <h2 className="font-semibold">Student enrollment</h2>
              <p className="mt-1 text-sm text-stone-500">
                Enter the student and their parent or guardian contact details.
              </p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <label className="text-sm font-medium">
                  First name *
                  <input
                    autoComplete="given-name"
                    className={`${inputClass} mt-1.5`}
                    maxLength={100}
                    name="firstName"
                    onChange={(event) => {
                      event.currentTarget.value = uppercaseText(event.currentTarget.value);
                    }}
                    onBlur={(event) => {
                      event.currentTarget.value = uppercaseText(event.currentTarget.value);
                    }}
                    required
                  />
                </label>
                <label className="text-sm font-medium">
                  Last name *
                  <input
                    autoComplete="family-name"
                    className={`${inputClass} mt-1.5`}
                    maxLength={100}
                    name="lastName"
                    onChange={(event) => {
                      event.currentTarget.value = uppercaseText(event.currentTarget.value);
                    }}
                    onBlur={(event) => {
                      event.currentTarget.value = uppercaseText(event.currentTarget.value);
                    }}
                    required
                  />
                </label>
                <label className="text-sm font-medium">
                  Birthday
                  <input className={`${inputClass} mt-1.5`} name="birthday" type="date" />
                </label>
                <label className="text-sm font-medium">
                  Center *
                  <select
                    className={`${inputClass} mt-1.5`}
                    defaultValue=""
                    name="centerId"
                    required
                  >
                    <option disabled value="">
                      Choose a center
                    </option>
                    {centers.map((center) => (
                      <option key={center.id} value={center.id}>
                        {center.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm font-medium">
                  Contact person
                  <input
                    autoComplete="name"
                    className={`${inputClass} mt-1.5`}
                    maxLength={160}
                    name="contactPerson"
                    onChange={(event) => {
                      event.currentTarget.value = uppercaseText(event.currentTarget.value);
                    }}
                    onBlur={(event) => {
                      event.currentTarget.value = uppercaseText(event.currentTarget.value);
                    }}
                  />
                </label>
                <label className="text-sm font-medium">
                  Contact number
                  <input
                    autoComplete="tel"
                    className={`${inputClass} mt-1.5`}
                    name="contactNumber"
                    inputMode="numeric"
                    type="tel"
                  />
                </label>
              </div>
              <div className="mt-4 flex flex-col-reverse justify-between gap-3 sm:flex-row sm:items-center">
                {permissions.create && (
                  <button
                    className="self-start text-sm font-semibold text-emerald-900 hover:underline"
                    onClick={() => setShowCenterForm(true)}
                    type="button"
                  >
                    + Add a center
                  </button>
                )}
                {permissions.create && (
                  <button
                    className="rounded-xl bg-emerald-900 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                    disabled={saving || centers.length === 0}
                    type="submit"
                  >
                    {saving ? "Saving…" : "Save enrollment"}
                  </button>
                )}
              </div>
              {!centers.length && (
                <p className="mt-3 text-sm text-amber-800">
                  Create a center before enrolling students.
                </p>
              )}
            </form>
          )}

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <label className="sr-only" htmlFor="student-search">
              Search students
            </label>
            <input
              className={`${inputClass} flex-1`}
              id="student-search"
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Search by student, center, or contact..."
              value={search}
            />
            <label className="sr-only" htmlFor="student-center-filter">
              Filter by center
            </label>
            <select
              className={`${inputClass} sm:max-w-64`}
              id="student-center-filter"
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
          </div>

          <div className="mt-4 overflow-x-auto rounded-xl border border-stone-200">
            <table className="w-full min-w-[60rem] text-left text-sm">
              <thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Birthday</th>
                  <th className="px-4 py-3">Center</th>
                  <th className="px-4 py-3">Contact person</th>
                  <th className="px-4 py-3">Contact number</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="sticky right-0 bg-stone-50 px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {pageStudents.map((student) => (
                  <tr key={student.id}>
                    <td className="px-4 py-3 font-medium">
                      <div className="flex items-center gap-3">
                        {student.profileImageUrl ? (
                          <PhotoPreview
                            alt={`${studentName(student)} profile photo`}
                            size={40}
                            src={student.profileImageUrl}
                          />
                        ) : (
                          <span
                            aria-hidden="true"
                            className="grid size-10 shrink-0 place-items-center rounded-full bg-stone-100 text-sm font-semibold text-stone-500"
                          >
                            {student.firstName.slice(0, 1)}
                          </span>
                        )}
                        <div>
                          <p>{studentName(student)}</p>
                          {permissions.update && (
                            <button
                              className="mt-1 text-xs font-medium text-emerald-900 hover:underline"
                              onClick={() => setPhotoStudent(student)}
                              type="button"
                            >
                              Manage photo
                            </button>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-stone-600">
                      {displayBirthday(student.birthday)}
                    </td>
                    <td className="px-4 py-3 text-stone-600">{student.centerName}</td>
                    <td className="px-4 py-3 text-stone-600">{student.contactPerson}</td>
                    <td className="px-4 py-3 text-stone-600">{student.contactNumber}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${student.isActive ? "bg-emerald-50 text-emerald-900" : "bg-stone-100 text-stone-600"}`}
                      >
                        {student.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="sticky right-0 bg-white px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-2 whitespace-nowrap">
                        {permissions.update && (
                          <TableAction
                            icon="edit"
                            label={`Edit ${studentName(student)}`}
                            tone="green"
                            onClick={() => {
                              setEditingStudent(student);
                            }}
                          />
                        )}
                        {permissions.delete && (
                          <TableAction
                            icon="delete"
                            label={`Delete ${studentName(student)}`}
                            tone="red"
                            disabled={deletingStudentId === student.id}
                            onClick={() => void deleteStudent(student)}
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {!loading && visibleStudents.length === 0 && (
                  <tr>
                    <td className="px-4 py-10 text-center text-stone-500" colSpan={7}>
                      {students.length
                        ? "No students match this search."
                        : "No students enrolled yet."}
                    </td>
                  </tr>
                )}
                {loading && (
                  <tr>
                    <td className="px-4 py-10 text-center text-stone-500" colSpan={7}>
                      Loading student list…
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            currentPage={currentPage}
            totalItems={visibleStudents.length}
            onPageChange={setPage}
            itemLabel="students"
          />
        </section>
      </div>

      {editingStudent && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-stone-950/45 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setEditingStudent(null);
          }}
          role="presentation"
        >
          <section
            aria-labelledby="edit-student-title"
            aria-modal="true"
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl sm:p-6"
            role="dialog"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-800">
                  Sunday School
                </p>
                <h2 className="mt-1 text-xl font-semibold" id="edit-student-title">
                  Edit student
                </h2>
                <p className="mt-1 text-sm text-stone-500">
                  Inactive students stay in the directory and history, but are excluded from future
                  attendance checklists.
                </p>
              </div>
              <button
                aria-label="Close edit student form"
                className="rounded-lg px-2 py-1 text-stone-500 hover:bg-stone-100"
                onClick={() => setEditingStudent(null)}
                type="button"
              >
                Close
              </button>
            </div>
            <div className="mt-5 flex items-center gap-4 rounded-xl bg-stone-50 p-3">
              {editingStudent.profileImageUrl ? (
                <PhotoPreview
                  alt={`${studentName(editingStudent)} profile photo`}
                  size={80}
                  src={editingStudent.profileImageUrl}
                />
              ) : (
                <div
                  aria-label="No profile photo"
                  className="grid size-20 shrink-0 place-items-center rounded-full bg-white text-2xl font-semibold text-stone-500"
                >
                  {editingStudent.firstName.slice(0, 1)}
                </div>
              )}
              <div>
                <p className="text-sm font-semibold">Profile photo</p>
                <p className="mt-1 text-xs text-stone-500">
                  {editingStudent.profileImageUrl
                    ? "View only. Use Manage photo in the student list to replace it."
                    : "No photo has been added. Use Manage photo in the student list to add one."}
                </p>
              </div>
            </div>
            <form className="mt-5" onSubmit={updateStudent}>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-medium">
                  First name *
                  <input
                    autoFocus
                    className={`${inputClass} mt-1.5`}
                    defaultValue={editingStudent.firstName}
                    maxLength={100}
                    name="firstName"
                    onChange={(event) => {
                      event.currentTarget.value = uppercaseText(event.currentTarget.value);
                    }}
                    onBlur={(event) => {
                      event.currentTarget.value = uppercaseText(event.currentTarget.value);
                    }}
                    required
                  />
                </label>
                <label className="text-sm font-medium">
                  Last name *
                  <input
                    className={`${inputClass} mt-1.5`}
                    defaultValue={editingStudent.lastName}
                    maxLength={100}
                    name="lastName"
                    onChange={(event) => {
                      event.currentTarget.value = uppercaseText(event.currentTarget.value);
                    }}
                    onBlur={(event) => {
                      event.currentTarget.value = uppercaseText(event.currentTarget.value);
                    }}
                    required
                  />
                </label>
                <label className="text-sm font-medium">
                  Birthday
                  <input
                    className={`${inputClass} mt-1.5`}
                    defaultValue={editingStudent.birthday ?? ""}
                    name="birthday"
                    type="date"
                  />
                </label>
                <label className="text-sm font-medium">
                  Center *
                  <select
                    className={`${inputClass} mt-1.5`}
                    defaultValue={String(editingStudent.centerId)}
                    name="centerId"
                    required
                  >
                    {centers.map((center) => (
                      <option key={center.id} value={center.id}>
                        {center.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm font-medium">
                  Contact person
                  <input
                    className={`${inputClass} mt-1.5`}
                    defaultValue={editingStudent.contactPerson}
                    maxLength={160}
                    name="contactPerson"
                    onChange={(event) => {
                      event.currentTarget.value = uppercaseText(event.currentTarget.value);
                    }}
                    onBlur={(event) => {
                      event.currentTarget.value = uppercaseText(event.currentTarget.value);
                    }}
                  />
                </label>
                <label className="text-sm font-medium">
                  Contact number
                  <input
                    className={`${inputClass} mt-1.5`}
                    defaultValue={editingStudent.contactNumber}
                    name="contactNumber"
                    inputMode="numeric"
                    type="tel"
                  />
                </label>
                <label className="text-sm font-medium sm:col-span-2">
                  Status
                  <select
                    className={`${inputClass} mt-1.5`}
                    defaultValue={editingStudent.isActive ? "active" : "inactive"}
                    name="status"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </label>
              </div>
              <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  className="rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-semibold text-stone-700"
                  onClick={() => setEditingStudent(null)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                  disabled={updatingStudent}
                  type="submit"
                >
                  {updatingStudent ? "Saving..." : "Save changes"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {photoStudent && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-stone-950/45 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && uploadingPhotoId === null) {
              setPhotoStudent(null);
            }
          }}
          role="presentation"
        >
          <section
            aria-labelledby="student-photo-title"
            aria-modal="true"
            className="w-full max-w-lg rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl sm:p-6"
            role="dialog"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold" id="student-photo-title">
                  Student photo
                </h2>
                <p className="mt-1 text-sm text-stone-500">{studentName(photoStudent)}</p>
              </div>
              <button
                className="rounded-lg px-2 py-1 text-sm text-stone-500 hover:bg-stone-100"
                disabled={uploadingPhotoId !== null}
                onClick={() => setPhotoStudent(null)}
                type="button"
              >
                Close
              </button>
            </div>
            <p className="mt-4 text-sm text-stone-600">
              Upload an existing photo or take a new one with this device’s camera.
            </p>
            {photoStudent.profileImageUrl && (
              <div className="mt-4 flex items-center gap-3 rounded-xl bg-stone-50 p-3">
                <PhotoPreview
                  alt={`${studentName(photoStudent)} profile photo`}
                  size={64}
                  src={photoStudent.profileImageUrl}
                />
                <p className="text-sm text-stone-600">Click the photo to view it larger.</p>
              </div>
            )}
            <div className="mt-4">
              <PhotoCaptureActions
                uploading={uploadingPhotoId === photoStudent.id}
                onUpload={(file) => uploadStudentPhoto(photoStudent, file)}
              />
            </div>
          </section>
        </div>
      )}

      {showCenterForm && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-stone-950/45 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowCenterForm(false);
          }}
        >
          <section
            aria-labelledby="new-center-title"
            aria-modal="true"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl"
            role="dialog"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-800">
                  Sunday School
                </p>
                <h2 className="mt-1 text-xl font-semibold" id="new-center-title">
                  Add a center
                </h2>
                <p className="mt-1 text-sm text-stone-500">
                  Use a unique name with 2 to 120 characters. Students and attendance totals are
                  grouped by center.
                </p>
              </div>
              <button
                aria-label="Close"
                className="rounded-lg px-2 py-1 text-stone-500 hover:bg-stone-100"
                onClick={() => setShowCenterForm(false)}
                type="button"
              >
                ×
              </button>
            </div>
            <form className="mt-5" onSubmit={addCenter}>
              <label className="text-sm font-medium">
                Center name
                <input
                  autoFocus
                  className={`${inputClass} mt-1.5`}
                  maxLength={120}
                  minLength={2}
                  name="centerName"
                  onChange={(event) => {
                    event.currentTarget.value = uppercaseText(event.currentTarget.value);
                  }}
                  onBlur={(event) => {
                    event.currentTarget.value = uppercaseText(event.currentTarget.value);
                  }}
                  placeholder="e.g. MARANATHA CENTER"
                  required
                />
              </label>
              <div className="mt-4 rounded-xl border border-stone-200 bg-stone-50 p-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold text-stone-800">Existing centers</p>
                  <span className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-stone-600">
                    {centers.length} total
                  </span>
                </div>
                {centers.length ? (
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {centers.map((center) => (
                      <li
                        className="rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-medium text-stone-700"
                        key={center.id}
                      >
                        {center.name}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-xs text-stone-500">No centers have been added yet.</p>
                )}
                <p className="mt-2 text-xs text-stone-500">
                  Center names are saved in uppercase. Existing names cannot be added again.
                </p>
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  className="rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-semibold text-stone-700"
                  onClick={() => setShowCenterForm(false)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                  disabled={addingCenter}
                  type="submit"
                >
                  {addingCenter ? "Adding…" : "Add center"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      {showImport && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-stone-950/45 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !importing) setShowImport(false);
          }}
          role="presentation"
        >
          <section
            aria-labelledby="student-import-title"
            aria-modal="true"
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl sm:p-6"
            role="dialog"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-800">
                  Sunday School
                </p>
                <h2 className="mt-1 text-xl font-semibold" id="student-import-title">
                  Enroll students from a spreadsheet
                </h2>
                <p className="mt-2 text-sm leading-6 text-stone-500">
                  Upload a CSV or Excel file with up to 500 students. First name, Last name, and
                  Center are required. Center names must match an active Sunday School center.
                </p>
              </div>
              <button
                aria-label="Close upload dialog"
                className="rounded-lg px-2 py-1 text-stone-500 hover:bg-stone-100"
                disabled={importing}
                onClick={() => setShowImport(false)}
                type="button"
              >
                Close
              </button>
            </div>
            <button
              className="mt-4 text-sm font-semibold text-emerald-900 hover:underline"
              onClick={downloadEnrollmentTemplate}
              type="button"
            >
              Download CSV template
            </button>
            <div className="mt-4 rounded-xl border border-emerald-100 bg-emerald-50/60 p-4">
              <p className="text-sm text-stone-700">
                Pull the latest responses from the connected private Google Sheet. Students are
                matched by name and center; changed birthday and contact details are updated, and
                new students are enrolled. Blank sheet fields leave saved details unchanged.
              </p>
              <button
                className="mt-3 rounded-xl border border-emerald-800 px-4 py-2.5 text-sm font-semibold text-emerald-900 hover:bg-white disabled:cursor-wait disabled:opacity-60"
                disabled={syncingSheet || importing}
                onClick={() => void syncGoogleSheet()}
                type="button"
              >
                {syncingSheet ? "Syncing responses…" : "Sync from Google Sheet"}
              </button>
            </div>
            <form className="mt-5" onSubmit={importStudents}>
              <label className="block text-sm font-medium">
                Student spreadsheet
                <input
                  accept=".csv,.xlsx,.xls"
                  className="mt-2 block w-full rounded-xl border border-stone-200 bg-white p-3 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:py-2 file:font-semibold file:text-emerald-900"
                  onChange={(event) => setImportFile(event.target.files?.[0] ?? null)}
                  type="file"
                />
              </label>
              <p className="mt-2 text-xs text-stone-500">
                Files are limited to 5 MB. All rows are validated before any student is enrolled.
                Use YYYY-MM-DD for birthdays and set contact numbers to plain text to keep leading
                zeros.
              </p>
              <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  className="rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-semibold text-stone-700"
                  disabled={importing}
                  onClick={() => setShowImport(false)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                  disabled={importing || !importFile}
                  type="submit"
                >
                  {importing ? "Checking and enrolling…" : "Validate and enroll"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      {confirmDialog}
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
