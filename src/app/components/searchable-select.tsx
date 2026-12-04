"use client";

import { useId, useMemo, useState } from "react";

export type SearchOption = { value: string; label: string };

export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = "Search or select...",
  disabled = false,
  inputClassName = "",
}: {
  options: SearchOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  inputClassName?: string;
}) {
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const listId = useId();
  const selected = options.find((option) => option.value === value);
  const visibleOptions = useMemo(() => {
    const normalized = (query ?? "").trim().toLowerCase();
    return normalized
      ? options.filter((option) => option.label.toLowerCase().includes(normalized))
      : options;
  }, [options, query]);

  return (
    <div className="relative">
      <input
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        autoComplete="off"
        disabled={disabled}
        value={query ?? selected?.label ?? ""}
        placeholder={placeholder}
        className={
          inputClassName ||
          "w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-700 disabled:bg-stone-50"
        }
        onFocus={() => {
          setQuery("");
          setOpen(true);
        }}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
      />
      {open && (
        <div
          id={listId}
          role="listbox"
          className="absolute z-30 mt-1 max-h-56 w-full overflow-y-auto rounded-xl border border-stone-200 bg-white p-1 shadow-lg"
        >
          {visibleOptions.length ? (
            visibleOptions.map((option) => (
              <button
                type="button"
                role="option"
                aria-selected={option.value === value}
                key={option.value}
                className={`block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-emerald-50 ${option.value === value ? "bg-emerald-50 font-medium text-emerald-900" : "text-stone-700"}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onChange(option.value);
                  setQuery(null);
                  setOpen(false);
                }}
              >
                {option.label}
              </button>
            ))
          ) : (
            <p className="px-3 py-2 text-sm text-stone-500">No matches found.</p>
          )}
        </div>
      )}
    </div>
  );
}
