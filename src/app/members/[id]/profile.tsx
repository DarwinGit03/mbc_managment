"use client";

import Link from "next/link";
import Image from "next/image";
import { PhotoCaptureActions } from "@/app/components/photo-capture-actions";
import { BrandLogo } from "@/app/components/brand-logo";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { MEMBER_STATUSES, type MemberStatus } from "@/lib/domain";
import { SearchableSelect } from "@/app/components/searchable-select";
import { FeedbackToast } from "@/app/components/feedback";
import { apiErrorMessage } from "@/lib/client/api-error";
import { emailValidationMessage, phoneValidationMessage, uppercaseText } from "@/lib/text-format";
import { formatMemberId } from "@/lib/member-id";
import { LogoutButton } from "../../dashboard/logout-button";

type Person = {
  id: number;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  profileImageUrl: string | null;
  status: MemberStatus;
  memberGroup: "youth" | "adult" | null;
  gender: "female" | "male" | "prefer_not_to_say" | null;
  churchPosition: string | null;
  churchPositionId: number | null;
  preferredName: string | null;
  birthDate: string | null;
  address: string | null;
  emergencyContactName: string | null;
  emergencyContactRelationship: string | null;
  emergencyContactPhone: string | null;
  staffNotes: string | null;
  memberSinceYear: number | null;
  savedDate: string | null;
  baptismDate: string | null;
  invitedByMemberId: number | null;
  invitedByName: string | null;
  createdByName: string | null;
  createdAt: string;
};

type FormValues = Omit<
  Person,
  "id" | "createdAt" | "invitedByName" | "createdByName" | "churchPosition" | "profileImageUrl"
>;

type DuplicateMatch = {
  id: number;
  firstName: string;
  lastName: string;
  email: string | null;
  birthDate: string | null;
  status: string;
};

type InviteHistoryItem = {
  id: number;
  activityType: "event_invitation" | "personal_follow_up" | "discipleship";
  activityName: string;
  activityDate: string | null;
  notes: string | null;
  recordedBy: string;
  recordedAt: string;
};

type MemberHistoryItem = {
  id: number;
  activityType: "gathering_registration" | "follow_up";
  activityName: string;
  activityDate: string | null;
  notes: string | null;
  nextFollowUpDate: string | null;
  recordedBy: string;
  recordedAt: string;
};

const emptyForm: FormValues = {
  firstName: "",
  lastName: "",
  email: null,
  phone: null,
  status: "active",
  memberGroup: null,
  gender: null,
  churchPositionId: null,
  preferredName: null,
  birthDate: null,
  address: null,
  emergencyContactName: null,
  emergencyContactRelationship: null,
  emergencyContactPhone: null,
  staffNotes: null,
  memberSinceYear: null,
  savedDate: null,
  baptismDate: null,
  invitedByMemberId: null,
};

function fieldValue(value: string | null | number) {
  return value ?? "";
}

export function MemberProfile({ id, readOnly = false }: { id?: number; readOnly?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const isNew = id === undefined;
  const [person, setPerson] = useState<Person | null>(null);
  const [inviteHistory, setInviteHistory] = useState<InviteHistoryItem[]>([]);
  const [memberHistory, setMemberHistory] = useState<MemberHistoryItem[]>([]);
  const [activeHistoryTab, setActiveHistoryTab] = useState<"member" | "invite">("member");
  const [showAllMemberHistory, setShowAllMemberHistory] = useState(false);
  const [showAllInviteHistory, setShowAllInviteHistory] = useState(false);
  const [people, setPeople] = useState<Pick<Person, "id" | "firstName" | "lastName">[]>([]);
  const [positionOptions, setPositionOptions] = useState<
    { id: number; name: string; isActive: boolean }[]
  >([]);
  const [form, setForm] = useState<FormValues | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [emailError, setEmailError] = useState("");
  const [sendMemberIdEmail, setSendMemberIdEmail] = useState(false);
  const [duplicateMatches, setDuplicateMatches] = useState<DuplicateMatch[]>([]);
  const [duplicateEmailMatches, setDuplicateEmailMatches] = useState<DuplicateMatch[]>([]);
  const [checkingDuplicate, setCheckingDuplicate] = useState(false);
  const duplicateCheckRequest = useRef(0);
  const [phoneError, setPhoneError] = useState("");
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoVersion, setPhotoVersion] = useState(0);
  const [emergencyPhoneError, setEmergencyPhoneError] = useState("");
  const [addedConfirmation, setAddedConfirmation] = useState<{
    id: number;
    savedBy: string | null;
    emailStatus: "not_requested" | "sent" | "not_configured" | "failed";
  } | null>(null);
  const [showUpdateChoice, setShowUpdateChoice] = useState(false);
  const [updateEmailStatus, setUpdateEmailStatus] = useState<
    "not_requested" | "sent" | "not_configured" | "failed" | "no_email"
  >("not_requested");

  useEffect(() => {
    // A cached profile route can be revisited with the same member ID.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShowUpdateChoice(false);
    setSendMemberIdEmail(false);
    setUpdateEmailStatus("not_requested");
  }, [pathname]);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const [profileResponse, ministriesResponse] = await Promise.all([
          id === undefined
            ? Promise.resolve(null)
            : fetch(`/api/members/${id}`, { cache: "no-store" }),
          readOnly ? Promise.resolve(null) : fetch("/api/ministries", { cache: "no-store" }),
        ]);
        const profileData = profileResponse ? await profileResponse.json() : null;
        const ministriesData = ministriesResponse ? await ministriesResponse.json() : null;
        if (profileResponse && !profileResponse.ok)
          throw new Error(apiErrorMessage(profileData, "Could not load this profile."));
        if (ministriesResponse && !ministriesResponse.ok)
          throw new Error(
            apiErrorMessage(ministriesData, "Could not load member and position lists."),
          );
        if (!active) return;
        setPeople(ministriesData?.members.filter((item: { id: number }) => item.id !== id) ?? []);
        setPositionOptions(ministriesData?.positions ?? []);
        if (profileData) {
          const loaded: Person = profileData.member;
          setShowAllMemberHistory(false);
          setShowAllInviteHistory(false);
          setPerson(loaded);
          setInviteHistory(profileData.inviteHistory ?? []);
          setMemberHistory(profileData.memberHistory ?? []);
          setForm({
            firstName: loaded.firstName,
            lastName: loaded.lastName,
            email: loaded.email,
            phone: loaded.phone,
            status: loaded.status,
            memberGroup: loaded.memberGroup,
            gender: loaded.gender,
            churchPositionId: loaded.churchPositionId,
            preferredName: loaded.preferredName,
            birthDate: loaded.birthDate,
            address: loaded.address,
            emergencyContactName: loaded.emergencyContactName,
            emergencyContactRelationship: loaded.emergencyContactRelationship,
            emergencyContactPhone: loaded.emergencyContactPhone,
            staffNotes: loaded.staffNotes,
            memberSinceYear: loaded.memberSinceYear,
            savedDate: loaded.savedDate,
            baptismDate: loaded.baptismDate,
            invitedByMemberId: loaded.invitedByMemberId,
          });
        } else {
          setPerson(null);
          setInviteHistory([]);
          setMemberHistory([]);
          setForm(emptyForm);
        }
      } catch (cause) {
        if (active)
          setError(cause instanceof Error ? cause.message : "Could not load this profile.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [id, readOnly]);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(""), 3500);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  function clearDuplicateResults() {
    duplicateCheckRequest.current += 1;
    setDuplicateMatches([]);
    setDuplicateEmailMatches([]);
    setCheckingDuplicate(false);
  }

  async function checkMemberDuplicates(values: {
    firstName?: string;
    lastName?: string;
    email?: string | null;
  }) {
    if (readOnly) return;
    const firstName = (values.firstName ?? form?.firstName ?? "").trim();
    const lastName = (values.lastName ?? form?.lastName ?? "").trim();
    const email = (values.email ?? form?.email ?? "").trim();
    const hasName = Boolean(firstName && lastName);
    const hasValidEmail = Boolean(email && !emailValidationMessage(email));
    if (!hasName && !hasValidEmail) {
      clearDuplicateResults();
      return;
    }

    const requestId = ++duplicateCheckRequest.current;
    setCheckingDuplicate(true);
    try {
      const params = new URLSearchParams();
      if (hasName) {
        params.set("firstName", firstName);
        params.set("lastName", lastName);
      }
      if (hasValidEmail) params.set("email", email);
      if (id !== undefined) params.set("excludeId", String(id));
      const response = await fetch(`/api/members/check-duplicate?${params}`, {
        cache: "no-store",
      });
      const data = await response.json();
      if (requestId !== duplicateCheckRequest.current) return;
      if (response.ok) {
        setDuplicateMatches(data.nameMatches);
        setDuplicateEmailMatches(data.emailMatches);
      } else {
        setDuplicateMatches([]);
        setDuplicateEmailMatches([]);
      }
    } catch {
      if (requestId === duplicateCheckRequest.current) {
        setDuplicateMatches([]);
        setDuplicateEmailMatches([]);
      }
    } finally {
      if (requestId === duplicateCheckRequest.current) setCheckingDuplicate(false);
    }
  }

  function setField<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setForm((current) => (current ? { ...current, [key]: value } : current));
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;
    const invalidEmail = emailValidationMessage(form.email ?? "");
    if (invalidEmail) {
      setEmailError(invalidEmail);
      return;
    }
    const invalidPhone = phoneValidationMessage(form.phone ?? "");
    if (invalidPhone) {
      setPhoneError(invalidPhone);
      return;
    }
    const invalidEmergencyPhone = phoneValidationMessage(form.emergencyContactPhone ?? "");
    if (invalidEmergencyPhone) {
      setEmergencyPhoneError(invalidEmergencyPhone);
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(isNew ? "/api/members" : `/api/members/${id}`, {
        method: isNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, sendMemberIdEmail }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(apiErrorMessage(data, "Could not save this profile."));
      }
      if (isNew) {
        setAddedConfirmation({
          id: data.member.id,
          savedBy: data.member.createdByName ?? null,
          emailStatus: data.emailStatus ?? "not_requested",
        });
        return;
      }
      setPerson(data.member);
      setUpdateEmailStatus(data.emailStatus ?? "not_requested");
      setNotice("Changes saved successfully.");
      setShowUpdateChoice(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this profile.");
    } finally {
      setSaving(false);
    }
  }

  async function uploadPhoto(file: File | undefined) {
    if (!file || !person) return;
    setPhotoUploading(true);
    setError("");
    try {
      const body = new FormData();
      body.set("photo", file);
      const response = await fetch(`/api/members/${person.id}/photo`, { method: "POST", body });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not upload profile photo."));
      setPerson((current) => (current ? { ...current, profileImageUrl: data.imageUrl } : current));
      setPhotoVersion((current) => current + 1);
      setNotice("Profile photo updated.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not upload profile photo.");
    } finally {
      setPhotoUploading(false);
    }
  }

  async function removePhoto() {
    if (!person) return;
    setPhotoUploading(true);
    setError("");
    try {
      const response = await fetch(`/api/members/${person.id}/photo`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not remove profile photo."));
      setPerson((current) => (current ? { ...current, profileImageUrl: null } : current));
      setNotice("Profile photo removed.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove profile photo.");
    } finally {
      setPhotoUploading(false);
    }
  }

  const inputClass =
    "w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-700";
  const labelClass = "mb-1.5 block text-sm font-medium text-stone-700";

  if (readOnly) {
    return (
      <main className="min-h-screen bg-[#faf9f6] text-stone-900">
        <header className="sticky top-0 z-40 border-b border-stone-200 bg-white">
          <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4 sm:px-10">
            <Link className="flex items-center gap-3" href="/dashboard">
              <BrandLogo />
              <span>
                <span className="block text-sm font-semibold">MBC Management</span>
                <span className="block text-xs text-stone-500">Member directory</span>
              </span>
            </Link>
            <LogoutButton />
          </div>
        </header>
        <div className="mx-auto max-w-5xl px-6 py-8 sm:px-10 sm:py-10">
          <Link href="/members" className="text-sm text-emerald-800 hover:underline">
            â† Back to Members
          </Link>
          {loading ? (
            <p className="py-16 text-center text-sm text-stone-500">Loading profileâ€¦</p>
          ) : !person ? (
            <p role="alert" className="mt-8 rounded-xl bg-red-50 p-4 text-sm text-stone-700">
              {error || "This person could not be found."}
            </p>
          ) : (
            <>
              <div className="mt-7 flex flex-wrap items-center gap-4">
                {person.profileImageUrl ? (
                  <Image
                    alt={`${person.firstName} ${person.lastName}`}
                    className="size-20 rounded-full border border-stone-200 object-cover"
                    height={80}
                    src={person.profileImageUrl}
                    unoptimized
                    width={80}
                  />
                ) : (
                  <span className="grid size-20 place-items-center rounded-full bg-stone-100 text-2xl font-semibold text-stone-500">
                    {person.firstName.slice(0, 1)}
                  </span>
                )}
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-800">
                    Member profile · View only
                  </p>
                  <h1 className="mt-1 text-3xl font-semibold tracking-tight">
                    {person.firstName} {person.lastName}
                  </h1>
                  <p className="mt-1 text-xs font-medium text-stone-500">
                    User ID: {formatMemberId(person.id)}
                  </p>
                  <p className="mt-1 text-sm capitalize text-stone-500">{person.status}</p>
                </div>
              </div>
              <section className="mt-6 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-7">
                <h2 className="text-lg font-semibold">Member details</h2>
                <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                  {[
                    ["Preferred name", person.preferredName],
                    ["Email", person.email],
                    ["Contact number", person.phone],
                    ["Birthday", person.birthDate],
                    ["Address", person.address],
                    ["Member group", person.memberGroup],
                    ["Gender", person.gender?.replaceAll("_", " ")],
                    ["Church position", person.churchPosition],
                    ["Emergency contact", person.emergencyContactName],
                    ["Emergency relationship", person.emergencyContactRelationship],
                    ["Emergency contact number", person.emergencyContactPhone],
                    ["Member since", person.memberSinceYear],
                    ["Baptism date", person.baptismDate],
                    ["Invited by", person.invitedByName],
                    ["Staff notes", person.staffNotes],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-xs font-medium text-stone-500">{label}</dt>
                      <dd className="mt-1 whitespace-pre-wrap text-sm text-stone-800">
                        {value || "Not recorded"}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            </>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#faf9f6] text-stone-900">
      <FeedbackToast message={error} kind="error" onDismiss={() => setError("")} />
      <FeedbackToast message={notice} kind="success" onDismiss={() => setNotice("")} />
      <header className="sticky top-0 z-40 border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4 sm:px-10">
          <Link className="flex items-center gap-3" href="/dashboard">
            <BrandLogo />
            <span>
              <span className="block text-sm font-semibold">MBC Management</span>
              <span className="block text-xs text-stone-500">Member directory</span>
            </span>
          </Link>
          <LogoutButton />
        </div>
      </header>
      <div className="mx-auto max-w-5xl px-6 py-8 sm:px-10 sm:py-10">
        <Link href="/members" className="text-sm text-emerald-800 hover:underline">
          â† Back to Members
        </Link>
        {loading ? (
          <p className="py-16 text-center text-sm text-stone-500">Loading profileâ€¦</p>
        ) : (!isNew && !person) || !form ? (
          <p role="alert" className="mt-8 rounded-xl bg-red-50 p-4 text-sm text-stone-700">
            {error || "This person could not be found."}
          </p>
        ) : (
          <>
            <div className="mt-7 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-800">
                  {isNew ? "New member" : "Member profile"}
                </p>
                <h1 className="mt-2 text-3xl font-semibold tracking-tight">
                  {isNew ? "Add a member" : `${person?.firstName} ${person?.lastName}`}
                </h1>
                {!isNew && person && (
                  <p className="mt-1 text-xs font-medium text-stone-500">
                    User ID: {formatMemberId(person.id)}
                  </p>
                )}
                <p className="mt-2 text-sm text-stone-500">
                  {person
                    ? "Update details and select Save changes below."
                    : "Add their name first; other details are optional and can be completed later."}
                </p>
              </div>
              <label className="w-full sm:w-48">
                <span className={labelClass}>Status</span>
                <select
                  className={inputClass}
                  value={form.status}
                  onChange={(e) => setField("status", e.target.value as MemberStatus)}
                >
                  {MEMBER_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {status[0].toUpperCase() + status.slice(1)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <form onSubmit={saveProfile} className="mt-7 space-y-6">
              <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-7">
                <h2 className="text-lg font-semibold">Profile photo</h2>
                <p className="mt-1 text-sm text-stone-500">
                  Choose a photo or use your device camera. JPEG, PNG, or WebP up to 5 MB.
                </p>
                {person ? (
                  <div className="mt-4 flex flex-wrap items-center gap-4">
                    {person.profileImageUrl ? (
                      <Image
                        alt={`${person.firstName} ${person.lastName}`}
                        className="size-20 rounded-full border border-stone-200 object-cover"
                        height={80}
                        src={`${person.profileImageUrl}?v=${photoVersion}`}
                        unoptimized
                        width={80}
                      />
                    ) : (
                      <div
                        aria-label="No profile photo"
                        className="grid size-20 place-items-center rounded-full bg-stone-100 text-2xl font-semibold text-stone-500"
                      >
                        {person.firstName.slice(0, 1)}
                      </div>
                    )}
                    <PhotoCaptureActions uploading={photoUploading} onUpload={uploadPhoto} />
                    {person.profileImageUrl && (
                      <button
                        className="rounded-xl px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                        disabled={photoUploading}
                        onClick={() => void removePhoto()}
                        type="button"
                      >
                        Remove photo
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="mt-4 rounded-xl bg-stone-50 p-3 text-sm text-stone-600">
                    Save the member record first, then upload their photo from the profile.
                  </p>
                )}
              </section>
              <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-7">
                <h2 className="text-lg font-semibold">Contact and personal details</h2>
                <p className="mt-1 text-sm text-stone-500">
                  Basic and optional details for staff follow-up.
                </p>
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <label>
                    <span className={labelClass}>First name *</span>
                    <input
                      required
                      className={inputClass}
                      value={form.firstName}
                      onChange={(e) => {
                        clearDuplicateResults();
                        setField("firstName", uppercaseText(e.target.value));
                      }}
                      onBlur={(e) => {
                        const firstName = uppercaseText(e.target.value);
                        setField("firstName", firstName);
                        void checkMemberDuplicates({
                          firstName,
                          lastName: form.lastName,
                          email: form.email,
                        });
                      }}
                    />
                  </label>
                  <label>
                    <span className={labelClass}>Last name *</span>
                    <input
                      required
                      className={inputClass}
                      value={form.lastName}
                      onChange={(e) => {
                        clearDuplicateResults();
                        setField("lastName", uppercaseText(e.target.value));
                      }}
                      onBlur={(e) => {
                        const lastName = uppercaseText(e.target.value);
                        setField("lastName", lastName);
                        void checkMemberDuplicates({
                          firstName: form.firstName,
                          lastName,
                          email: form.email,
                        });
                      }}
                    />
                  </label>
                  {((checkingDuplicate && form.firstName.trim() && form.lastName.trim()) ||
                    duplicateMatches.length > 0) && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 sm:col-span-2">
                      {checkingDuplicate ? (
                        <p className="text-sm text-amber-900">Checking for an existing member…</p>
                      ) : (
                        <>
                          <p className="text-sm font-semibold text-amber-950">
                            A member with this name already exists. Check the record before you
                            {isNew ? " add another one." : " save changes."}
                          </p>
                          <ul className="mt-2 space-y-1.5">
                            {duplicateMatches.map((match) => (
                              <li key={match.id}>
                                <Link
                                  href={`/members/${match.id}`}
                                  target="_blank"
                                  className="text-sm font-medium text-indigo-900 underline decoration-indigo-300 underline-offset-2"
                                >
                                  {match.firstName} {match.lastName} · {formatMemberId(match.id)}
                                  {match.birthDate ? ` · Birthday ${match.birthDate}` : ""}
                                </Link>
                                <span className="ml-2 text-xs capitalize text-stone-600">
                                  {match.status}
                                </span>
                              </li>
                            ))}
                          </ul>
                          <p className="mt-2 text-xs text-amber-900">
                            Names can be shared by different people. Review the record before you
                            continue.
                          </p>
                        </>
                      )}
                    </div>
                  )}
                  <label>
                    <span className={labelClass}>Preferred name/nickname</span>
                    <input
                      className={inputClass}
                      value={fieldValue(form.preferredName)}
                      onChange={(e) => setField("preferredName", uppercaseText(e.target.value))}
                      onBlur={(e) => setField("preferredName", uppercaseText(e.target.value))}
                    />
                  </label>
                  <label>
                    <span className={labelClass}>Birthday</span>
                    <input
                      className={inputClass}
                      type="date"
                      value={fieldValue(form.birthDate)}
                      onChange={(e) => setField("birthDate", e.target.value)}
                    />
                  </label>
                  <label>
                    <span className={labelClass}>Email address</span>
                    <input
                      className={inputClass}
                      type="email"
                      value={fieldValue(form.email)}
                      aria-invalid={Boolean(emailError)}
                      aria-describedby={emailError ? "member-email-error" : undefined}
                      onChange={(e) => {
                        clearDuplicateResults();
                        setField("email", e.target.value);
                        setEmailError(emailValidationMessage(e.target.value));
                      }}
                      onBlur={(e) => {
                        void checkMemberDuplicates({
                          firstName: form.firstName,
                          lastName: form.lastName,
                          email: e.target.value,
                        });
                      }}
                    />
                    {emailError && (
                      <span
                        className="mt-1 block text-xs font-normal text-red-700"
                        id="member-email-error"
                        role="alert"
                      >
                        {emailError}
                      </span>
                    )}
                  </label>
                  {(duplicateEmailMatches.length > 0 ||
                    (checkingDuplicate && Boolean(form.email?.trim()))) && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 sm:col-span-2">
                      {checkingDuplicate && duplicateEmailMatches.length === 0 ? (
                        <p className="text-sm text-amber-900">Checking this email address…</p>
                      ) : (
                        <>
                          <p className="text-sm font-semibold text-amber-950">
                            This email address is already used by another member.
                          </p>
                          <ul className="mt-2 space-y-1.5">
                            {duplicateEmailMatches.map((match) => (
                              <li key={match.id}>
                                <Link
                                  href={`/members/${match.id}`}
                                  target="_blank"
                                  className="text-sm font-medium text-indigo-900 underline decoration-indigo-300 underline-offset-2"
                                >
                                  {match.firstName} {match.lastName} · {formatMemberId(match.id)}
                                  {match.email ? ` · ${match.email}` : ""}
                                </Link>
                              </li>
                            ))}
                          </ul>
                        </>
                      )}
                    </div>
                  )}

                  <label>
                    <span className={labelClass}>Contact number</span>
                    <input
                      className={inputClass}
                      type="tel"
                      inputMode="numeric"
                      value={fieldValue(form.phone)}
                      aria-invalid={Boolean(phoneError)}
                      aria-describedby={phoneError ? "member-phone-error" : undefined}
                      onChange={(e) => {
                        setField("phone", e.target.value);
                        setPhoneError(phoneValidationMessage(e.target.value));
                      }}
                    />
                    {phoneError && (
                      <span
                        className="mt-1 block text-xs font-normal text-red-700"
                        id="member-phone-error"
                        role="alert"
                      >
                        {phoneError}
                      </span>
                    )}
                  </label>
                  <label>
                    <span className={labelClass}>Age group</span>
                    <select
                      className={inputClass}
                      value={form.memberGroup ?? ""}
                      onChange={(e) =>
                        setField(
                          "memberGroup",
                          (e.target.value || null) as FormValues["memberGroup"],
                        )
                      }
                    >
                      <option value="">Not recorded</option>
                      <option value="kids">Kids</option>
                      <option value="youth">Youth</option>
                      <option value="adult">Adult</option>
                    </select>
                  </label>
                  <label>
                    <span className={labelClass}>Gender</span>
                    <select
                      className={inputClass}
                      value={form.gender ?? ""}
                      onChange={(e) =>
                        setField("gender", (e.target.value || null) as FormValues["gender"])
                      }
                    >
                      <option value="">Not recorded</option>
                      <option value="female">Female</option>
                      <option value="male">Male</option>
                    </select>
                  </label>
                  <label>
                    <span className={labelClass}>Position</span>
                    <SearchableSelect
                      options={[
                        { value: "", label: "Not recorded" },
                        ...positionOptions
                          .filter((item) => item.isActive || item.id === form.churchPositionId)
                          .map((item) => ({ value: String(item.id), label: item.name })),
                      ]}
                      value={String(fieldValue(form.churchPositionId))}
                      onChange={(value) =>
                        setField("churchPositionId", value ? Number(value) : null)
                      }
                      placeholder="Search positions..."
                    />
                  </label>
                  <label className="sm:col-span-2">
                    <span className={labelClass}>Address</span>
                    <textarea
                      className={inputClass}
                      rows={2}
                      value={fieldValue(form.address)}
                      onChange={(e) => setField("address", e.target.value)}
                    />
                  </label>
                </div>
              </section>
              <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-7">
                <h2 className="text-lg font-semibold">Emergency contact</h2>
                <div className="mt-5 grid gap-4 sm:grid-cols-3">
                  <label>
                    <span className={labelClass}>Contact name</span>
                    <input
                      className={inputClass}
                      value={fieldValue(form.emergencyContactName)}
                      onChange={(e) =>
                        setField("emergencyContactName", uppercaseText(e.target.value))
                      }
                      onBlur={(e) =>
                        setField("emergencyContactName", uppercaseText(e.target.value))
                      }
                    />
                  </label>
                  <label>
                    <span className={labelClass}>Relationship</span>
                    <input
                      className={inputClass}
                      value={fieldValue(form.emergencyContactRelationship)}
                      onChange={(e) => setField("emergencyContactRelationship", e.target.value)}
                    />
                  </label>
                  <label>
                    <span className={labelClass}>Contact number</span>
                    <input
                      className={inputClass}
                      type="tel"
                      inputMode="numeric"
                      value={fieldValue(form.emergencyContactPhone)}
                      aria-invalid={Boolean(emergencyPhoneError)}
                      aria-describedby={emergencyPhoneError ? "emergency-phone-error" : undefined}
                      onChange={(e) => {
                        setField("emergencyContactPhone", e.target.value);
                        setEmergencyPhoneError(phoneValidationMessage(e.target.value));
                      }}
                    />
                    {emergencyPhoneError && (
                      <span
                        className="mt-1 block text-xs font-normal text-red-700"
                        id="emergency-phone-error"
                        role="alert"
                      >
                        {emergencyPhoneError}
                      </span>
                    )}
                  </label>
                </div>
              </section>
              <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-7">
                <h2 className="text-lg font-semibold">Membership and follow-up</h2>
                <p className="mt-1 text-sm text-stone-500">
                  Record their membership year, saved date, inviter, and baptism date.
                </p>
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <label>
                    <span className={labelClass}>Member since (year)</span>
                    <input
                      className={inputClass}
                      type="number"
                      min={1901}
                      max={new Date().getFullYear()}
                      step={1}
                      inputMode="numeric"
                      placeholder="e.g. 2020"
                      value={fieldValue(form.memberSinceYear)}
                      onChange={(e) =>
                        setField("memberSinceYear", e.target.value ? Number(e.target.value) : null)
                      }
                    />
                  </label>
                  <label>
                    <span className={labelClass}>Invited by</span>
                    <SearchableSelect
                      options={[
                        { value: "", label: "Not recorded" },
                        ...people.map((item) => ({
                          value: String(item.id),
                          label: `${item.firstName} ${item.lastName}`,
                        })),
                      ]}
                      value={String(fieldValue(form.invitedByMemberId))}
                      onChange={(value) =>
                        setField("invitedByMemberId", value ? Number(value) : null)
                      }
                      placeholder="Search members..."
                    />
                  </label>
                  <label>
                    <span className={labelClass}>Date saved</span>
                    <input
                      className={inputClass}
                      type="date"
                      value={fieldValue(form.savedDate)}
                      onChange={(e) => setField("savedDate", e.target.value || null)}
                    />
                  </label>
                  <label>
                    <span className={labelClass}>Date baptized</span>
                    <input
                      className={inputClass}
                      type="date"
                      value={fieldValue(form.baptismDate)}
                      onChange={(e) => setField("baptismDate", e.target.value)}
                    />
                  </label>
                  {person?.invitedByName && (
                    <p className="text-xs text-stone-500 sm:col-span-2">
                      Currently recorded as invited by {person.invitedByName}.
                    </p>
                  )}
                </div>
              </section>
              {!isNew && (
                <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-7">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-semibold">Member and invite history</h2>
                      <p className="mt-1 text-sm text-stone-500">
                        Review this member’s follow-ups, gathering registrations, and linked invite
                        history.
                      </p>
                    </div>
                    <Link
                      href="/invite-registrations"
                      className="text-sm font-medium text-emerald-800 hover:underline"
                    >
                      Open invite registrations
                    </Link>
                  </div>
                  <div className="mt-5 flex gap-2 border-b border-stone-200" role="tablist">
                    {(
                      [
                        ["member", "Member history"],
                        ["invite", "Invite history"],
                      ] as const
                    ).map(([tab, label]) => (
                      <button
                        aria-selected={activeHistoryTab === tab}
                        className={`border-b-2 px-3 py-2 text-sm font-medium ${activeHistoryTab === tab ? "border-emerald-800 text-emerald-900" : "border-transparent text-stone-500 hover:text-stone-800"}`}
                        key={tab}
                        onClick={() => setActiveHistoryTab(tab)}
                        role="tab"
                        type="button"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {activeHistoryTab === "member" && memberHistory.length === 0 ? (
                    <p className="mt-5 rounded-xl bg-stone-50 px-4 py-3 text-sm text-stone-600">
                      No member follow-ups or gathering registrations have been recorded.
                    </p>
                  ) : activeHistoryTab === "member" ? (
                    <>
                      <ol className="mt-5 space-y-3" role="tabpanel">
                        {memberHistory
                          .slice(0, showAllMemberHistory ? undefined : 5)
                          .map((item) => (
                            <li
                              key={`${item.activityType}-${item.id}`}
                              className="rounded-xl border border-stone-200 px-4 py-3"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div>
                                  <p className="font-medium">{item.activityName}</p>
                                  <p className="mt-1 text-xs text-stone-500">
                                    {item.activityType === "gathering_registration"
                                      ? "Gathering registration"
                                      : "Member follow-up"}
                                    {item.activityDate
                                      ? ` · ${new Date(`${item.activityDate}T00:00:00`).toLocaleDateString()}`
                                      : ""}
                                  </p>
                                </div>
                                <p className="text-xs text-stone-500">
                                  Recorded by {item.recordedBy} · {item.recordedAt}
                                </p>
                              </div>
                              {item.notes && (
                                <p className="mt-3 whitespace-pre-wrap text-sm text-stone-700">
                                  {item.notes}
                                </p>
                              )}
                              {item.nextFollowUpDate && (
                                <p className="mt-2 text-xs text-amber-800">
                                  Next follow-up: {item.nextFollowUpDate}
                                </p>
                              )}
                            </li>
                          ))}
                      </ol>
                      {memberHistory.length > 5 && (
                        <button
                          type="button"
                          className="mt-4 text-sm font-medium text-emerald-800 hover:underline"
                          onClick={() => setShowAllMemberHistory((shown) => !shown)}
                        >
                          {showAllMemberHistory
                            ? "Show fewer"
                            : `See more (${memberHistory.length - 5})`}
                        </button>
                      )}
                    </>
                  ) : inviteHistory.length === 0 ? (
                    <p className="mt-5 rounded-xl bg-stone-50 px-4 py-3 text-sm text-stone-600">
                      No invite history is linked to this member yet.
                    </p>
                  ) : (
                    <>
                      <ol className="mt-5 space-y-3" role="tabpanel">
                        {inviteHistory
                          .slice(0, showAllInviteHistory ? undefined : 5)
                          .map((item) => (
                            <li
                              key={item.id}
                              className="rounded-xl border border-stone-200 px-4 py-3"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div>
                                  <p className="font-medium">{item.activityName}</p>
                                  <p className="mt-1 text-xs text-stone-500">
                                    {item.activityType === "event_invitation"
                                      ? "Gathering invitation"
                                      : "Personal follow-up"}
                                    {item.activityDate
                                      ? ` · ${new Date(`${item.activityDate}T00:00:00`).toLocaleDateString()}`
                                      : ""}
                                  </p>
                                </div>
                                <p className="text-xs text-stone-500">
                                  Recorded by {item.recordedBy} · {item.recordedAt}
                                </p>
                              </div>
                              {item.notes && (
                                <p className="mt-3 whitespace-pre-wrap text-sm text-stone-700">
                                  {item.notes}
                                </p>
                              )}
                            </li>
                          ))}
                      </ol>
                      {inviteHistory.length > 5 && (
                        <button
                          type="button"
                          className="mt-4 text-sm font-medium text-emerald-800 hover:underline"
                          onClick={() => setShowAllInviteHistory((shown) => !shown)}
                        >
                          {showAllInviteHistory
                            ? "Show fewer"
                            : `See more (${inviteHistory.length - 5})`}
                        </button>
                      )}
                    </>
                  )}
                </section>
              )}
              <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-7">
                <h2 className="text-lg font-semibold">Staff notes</h2>
                <p className="mt-1 text-sm text-stone-500">Visible to admins and leaders.</p>
                <textarea
                  className={`${inputClass} mt-5`}
                  rows={5}
                  maxLength={5000}
                  value={fieldValue(form.staffNotes)}
                  onChange={(e) => setField("staffNotes", e.target.value)}
                />
              </section>

              {!readOnly && (
                <label className="flex items-start gap-2 rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm">
                  <input
                    type="checkbox"
                    checked={sendMemberIdEmail}
                    disabled={!form.email}
                    onChange={(event) => setSendMemberIdEmail(event.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-emerald-900"
                  />
                  <span>
                    <span className="block font-medium text-stone-800">
                      Email the member their 5-digit Church Number / User ID
                    </span>
                    <span className="mt-0.5 block text-xs text-stone-500">
                      They can enter this ID in the online registration form to match their Google
                      Sheets response to this record.
                    </span>
                  </span>
                </label>
              )}
              <div className="flex flex-col-reverse justify-between gap-3 border-t border-stone-200 pt-5 sm:flex-row sm:items-center">
                <Link
                  href="/members"
                  className="text-center text-sm text-stone-600 hover:text-stone-900"
                >
                  Cancel and return to Members
                </Link>
                <button
                  disabled={saving}
                  className="rounded-xl bg-emerald-900 px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50"
                >
                  {saving
                    ? isNew
                      ? "Adding memberâ€¦"
                      : "Saving changesâ€¦"
                    : isNew
                      ? "Add member"
                      : "Save changes"}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
      {showUpdateChoice && person && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-stone-950/40 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowUpdateChoice(false);
          }}
          role="presentation"
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="member-update-saved-title"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
          >
            <h2 id="member-update-saved-title" className="text-xl font-semibold">
              Changes saved successfully
            </h2>
            <p className="mt-2 text-sm leading-6 text-stone-600">
              Continue reviewing {person.firstName} {person.lastName}&apos;s record, or return to
              the workspace home.
            </p>
            {updateEmailStatus !== "not_requested" && (
              <p className="mt-3 rounded-xl bg-stone-50 px-3 py-2 text-sm text-stone-700">
                {updateEmailStatus === "sent"
                  ? "The Church Number / User ID email was sent."
                  : updateEmailStatus === "not_configured"
                    ? "Changes were saved, but email is not configured. Share the number manually."
                    : updateEmailStatus === "no_email"
                      ? "Changes were saved, but this member has no email address."
                      : "Changes were saved, but the email could not be sent. Share the number manually."}
              </p>
            )}
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => {
                  setShowUpdateChoice(false);
                  router.push("/members");
                }}
                className="rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50"
              >
                Go to Members list
              </button>
              <button
                type="button"
                onClick={() => setShowUpdateChoice(false)}
                className="rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-800"
              >
                Continue editing
              </button>
            </div>
          </section>
        </div>
      )}
      {addedConfirmation && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-stone-950/40 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setAddedConfirmation(null);
          }}
          role="presentation"
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="person-saved-title"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div
              className="grid size-11 place-items-center rounded-full bg-emerald-100 text-xl font-bold text-emerald-800"
              aria-hidden="true"
            >
              âœ“
            </div>
            <h2 id="person-saved-title" className="mt-4 text-xl font-semibold">
              Member saved successfully
            </h2>
            <p className="mt-2 text-sm leading-6 text-stone-600">
              {form?.firstName} {form?.lastName} has been added to Members.
            </p>
            <p className="mt-2 rounded-xl bg-stone-50 px-3 py-2 text-sm text-stone-700">
              Church Number / User ID:{" "}
              <span className="font-semibold">{formatMemberId(addedConfirmation.id)}</span>
            </p>
            {addedConfirmation.emailStatus !== "not_requested" && (
              <p className="mt-2 text-sm text-stone-600">
                {addedConfirmation.emailStatus === "sent"
                  ? "The Church Number / User ID email was sent."
                  : addedConfirmation.emailStatus === "not_configured"
                    ? "The member was saved, but email is not configured. Share the number manually."
                    : "The member was saved, but the email could not be sent. Share the number manually."}
              </p>
            )}
            <p className="mt-1 text-sm text-stone-600">
              Added by{" "}
              <span className="font-medium text-stone-900">
                {addedConfirmation.savedBy ?? "Not recorded"}
              </span>
              .
            </p>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => router.push("/members")}
                className="rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50"
              >
                Back to Members
              </button>
              <button
                type="button"
                onClick={() => router.push(`/members/${addedConfirmation.id}`)}
                className="rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-800"
              >
                Review profile
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
