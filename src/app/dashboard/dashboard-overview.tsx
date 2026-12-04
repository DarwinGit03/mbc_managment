"use client";

import { useState } from "react";

export type OverviewStats = {
  statuses: Record<string, number>;
  ageGroups: Record<string, number>;
  genders: Record<string, number>;
  activeMinistries: number;
  error?: string;
};

export function DashboardOverviewButton({ stats }: { stats: OverviewStats }) {
  const [open, setOpen] = useState(false);
  const groups = [
    { label: "Active", value: stats.statuses.active ?? 0, tint: "text-emerald-800" },
    { label: "Inactive", value: stats.statuses.inactive ?? 0, tint: "text-stone-700" },
    { label: "Abroad", value: stats.statuses.abroad ?? 0, tint: "text-sky-800" },
    { label: "Other", value: stats.statuses.other ?? 0, tint: "text-amber-800" },
    { label: "Youth", value: stats.ageGroups.youth ?? 0, tint: "text-violet-800" },
    { label: "Adults", value: stats.ageGroups.adult ?? 0, tint: "text-indigo-800" },
  ];
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-100"
      >
        View overview
      </button>
      {open && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-stone-950/45 p-3 sm:p-6"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="overview-title"
            className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-[#faf9f6] p-5 shadow-2xl sm:p-7"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-800">
                  Quick view
                </p>
                <h2 id="overview-title" className="mt-1 text-2xl font-semibold">
                  Church overview
                </h2>
                <p className="mt-1 text-sm text-stone-500">Member totals and ministry summary.</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm text-stone-700"
              >
                Close
              </button>
            </div>
            {stats.error ? (
              <p role="alert" className="mt-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-800">
                {stats.error}
              </p>
            ) : (
              <>
                <h3 className="mt-6 text-sm font-semibold">Members</h3>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {groups.map((item) => (
                    <article
                      key={item.label}
                      className="rounded-xl border border-stone-200 bg-white p-4"
                    >
                      <p className="text-xs text-stone-500">{item.label}</p>
                      <p className={`mt-1 text-3xl font-semibold ${item.tint}`}>{item.value}</p>
                      <p className="mt-1 text-[11px] text-stone-400">members</p>
                    </article>
                  ))}
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <article className="rounded-xl border border-stone-200 bg-white p-4">
                    <h3 className="text-sm font-semibold">Gender (recorded)</h3>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {[
                        ["Female", stats.genders.female ?? 0],
                        ["Male", stats.genders.male ?? 0],
                      ].map(([label, count]) => (
                        <span
                          key={label}
                          className="rounded-full bg-stone-100 px-3 py-1.5 text-xs text-stone-700"
                        >
                          {label}: <strong>{count}</strong>
                        </span>
                      ))}
                    </div>
                  </article>
                  <article className="rounded-xl border border-stone-200 bg-white p-4">
                    <h3 className="text-sm font-semibold">Ministries</h3>
                    <p className="mt-2 text-3xl font-semibold text-emerald-900">
                      {stats.activeMinistries}
                    </p>
                    <p className="text-xs text-stone-500">active ministries</p>
                  </article>
                </div>
                <p className="mt-4 text-xs text-stone-500">
                  Age group and gender totals count only profiles where those optional details are
                  recorded.
                </p>
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}
