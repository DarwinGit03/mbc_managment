"use client";

import Link from "next/link";
import type { ReactNode } from "react";

export type TableActionIcon =
  | "edit"
  | "delete"
  | "view"
  | "history"
  | "merge"
  | "member"
  | "access"
  | "toggle"
  | "followup"
  | "photo"
  | "restore";

const paths: Record<TableActionIcon, ReactNode> = {
  edit: (
    <>
      <path d="M12 20h9" />
      <path d="m16.5 3.5 4 4L8 20l-5 1 1-5Z" />
    </>
  ),
  delete: (
    <>
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="m19 6-1 14H6L5 6" />
      <path d="M10 11v5M14 11v5" />
    </>
  ),
  view: (
    <>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  history: (
    <>
      <path d="M3 12a9 9 0 1 0 2.64-6.36L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  merge: (
    <>
      <path d="M7 4v4a5 5 0 0 0 5 5h5" />
      <path d="m14 9 4 4-4 4" />
      <path d="M7 20v-2a5 5 0 0 1 5-5" />
    </>
  ),
  member: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="10" cy="7" r="4" />
      <path d="M19 8v6M16 11h6" />
    </>
  ),
  access: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M7 9h10M7 13h6" />
    </>
  ),
  toggle: (
    <>
      <path d="M8 5h8a7 7 0 0 1 0 14H8A7 7 0 0 1 8 5Z" />
      <circle cx="8" cy="12" r="3" />
    </>
  ),
  followup: (
    <>
      <path d="M12 20s-8-4.5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 6.5-8 11-8 11Z" />
      <path d="M12 9v6M9 12h6" />
    </>
  ),
  photo: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <circle cx="12" cy="12" r="3" />
      <path d="M7 5l1-2h8l1 2" />
    </>
  ),
  restore: (
    <>
      <path d="M3 12a9 9 0 1 0 2.64-6.36L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 8v4l3 2" />
    </>
  ),
};

export function TableAction({
  label,
  icon,
  onClick,
  href,
  disabled = false,
  tone = "neutral",
}: {
  label: string;
  icon: TableActionIcon;
  onClick?: () => void;
  href?: string;
  disabled?: boolean;
  tone?: "neutral" | "blue" | "green" | "amber" | "red";
}) {
  const toneClass = {
    neutral: "border-stone-200 text-stone-700 hover:bg-stone-50",
    blue: "border-blue-200 text-blue-800 hover:bg-blue-50",
    green: "border-emerald-200 text-emerald-900 hover:bg-emerald-50",
    amber: "border-amber-200 text-amber-900 hover:bg-amber-50",
    red: "border-red-200 text-red-700 hover:bg-red-50",
  }[tone];

  const iconContent = (
    <>
      <svg
        aria-hidden="true"
        className="size-4"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
        viewBox="0 0 24 24"
      >
        {paths[icon]}
      </svg>
      <span className="sr-only">{label}</span>
    </>
  );

  const className = `inline-flex size-9 shrink-0 items-center justify-center rounded-xl border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed disabled:opacity-50 ${toneClass}`;

  if (href) {
    return (
      <Link href={href} aria-label={label} title={label} className={className}>
        {iconContent}
      </Link>
    );
  }

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={className}
    >
      {iconContent}
    </button>
  );
}
