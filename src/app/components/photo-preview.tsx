"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

export function PhotoPreview({ src, alt, size }: { src: string; alt: string; size: number }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open]);

  return (
    <>
      <button
        aria-label={`View larger photo: ${alt}`}
        className="shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27377f]"
        onClick={() => setOpen(true)}
        type="button"
      >
        <Image
          alt={alt}
          className="rounded-full border border-stone-200 object-cover transition hover:brightness-95"
          height={size}
          src={src}
          unoptimized
          width={size}
        />
      </button>
      {open && (
        <div
          className="fixed inset-0 z-[130] grid place-items-center bg-stone-950/80 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
          role="presentation"
        >
          <section
            aria-label={`Large photo: ${alt}`}
            aria-modal="true"
            className="relative flex max-h-[92vh] w-full max-w-3xl flex-col items-center rounded-2xl bg-white p-4 shadow-2xl sm:p-6"
            role="dialog"
          >
            <button
              aria-label="Close photo preview"
              className="mb-3 self-end rounded-lg border border-stone-200 px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
              onClick={() => setOpen(false)}
              type="button"
            >
              Close
            </button>
            <Image
              alt={alt}
              className="max-h-[78vh] w-auto max-w-full rounded-xl object-contain"
              height={1200}
              src={src}
              unoptimized
              width={1200}
            />
          </section>
        </div>
      )}
    </>
  );
}
