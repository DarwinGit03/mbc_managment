"use client";

import { TABLE_PAGE_SIZE } from "@/lib/table-config";

export { TABLE_PAGE_SIZE };

export function Pagination({
  currentPage,
  totalItems,
  onPageChange,
  itemLabel,
}: {
  currentPage: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  itemLabel: string;
}) {
  const pageCount = Math.max(1, Math.ceil(totalItems / TABLE_PAGE_SIZE));
  const safePage = Math.min(currentPage, pageCount);
  const firstItem = totalItems === 0 ? 0 : (safePage - 1) * TABLE_PAGE_SIZE + 1;
  const lastItem = Math.min(safePage * TABLE_PAGE_SIZE, totalItems);

  return (
    <nav
      aria-label={`${itemLabel} pagination`}
      className="mt-4 flex flex-col gap-3 border-t border-stone-100 pt-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="text-xs text-stone-500">
        Showing {firstItem}–{lastItem} of {totalItems} {itemLabel}
      </p>
      <div className="flex items-center justify-between gap-3 sm:justify-end">
        <button
          type="button"
          onClick={() => onPageChange(safePage - 1)}
          disabled={safePage <= 1}
          className="rounded-lg border border-stone-200 px-3 py-2 text-sm text-stone-700 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Previous
        </button>
        <span aria-live="polite" className="min-w-20 text-center text-xs text-stone-500">
          Page {safePage} of {pageCount}
        </span>
        <button
          type="button"
          onClick={() => onPageChange(safePage + 1)}
          disabled={safePage >= pageCount}
          className="rounded-lg border border-stone-200 px-3 py-2 text-sm text-stone-700 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Next
        </button>
      </div>
    </nav>
  );
}
