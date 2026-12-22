"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

export function FeedbackToast({
  message,
  kind,
  onDismiss,
}: {
  message: string;
  kind: "success" | "error" | "info";
  onDismiss: () => void;
}) {
  const pathname = usePathname();
  const previousPathnameRef = useRef(pathname);
  const dismissRef = useRef(onDismiss);
  useEffect(() => {
    dismissRef.current = onDismiss;
  }, [onDismiss]);
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => dismissRef.current(), 4500);
    return () => window.clearTimeout(timer);
  }, [message]);
  useEffect(() => {
    if (previousPathnameRef.current !== pathname) {
      previousPathnameRef.current = pathname;
      dismissRef.current();
    }
  }, [pathname]);
  useEffect(() => {
    function dismissOnPageExit() {
      dismissRef.current();
    }

    window.addEventListener("pagehide", dismissOnPageExit);
    window.addEventListener("pageshow", dismissOnPageExit);
    return () => {
      window.removeEventListener("pagehide", dismissOnPageExit);
      window.removeEventListener("pageshow", dismissOnPageExit);
    };
  }, []);

  if (!message) return null;
  const success = kind === "success";
  const error = kind === "error";
  const colors = success
    ? "border-emerald-200 text-emerald-950"
    : error
      ? "border-red-200 text-red-950"
      : "border-sky-200 text-sky-950";
  const icon = success ? "✓" : error ? "!" : "i";
  const iconColor = success
    ? "bg-emerald-100 text-emerald-800"
    : error
      ? "bg-red-100 text-red-800"
      : "bg-sky-100 text-sky-800";

  return (
    <div
      role={error ? "alert" : "status"}
      aria-live={error ? "assertive" : "polite"}
      className={`fixed right-4 top-4 z-[100] flex w-[min(24rem,calc(100vw-2rem))] items-start gap-3 rounded-2xl border bg-white px-4 py-3.5 shadow-xl ${colors}`}
    >
      <span
        aria-hidden="true"
        className={`grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold ${iconColor}`}
      >
        {icon}
      </span>
      <p className="flex-1 pt-1 text-sm leading-5">{message}</p>
      <button
        type="button"
        aria-label="Dismiss message"
        onClick={onDismiss}
        className="rounded-lg px-1.5 py-1 text-lg leading-none text-stone-400 hover:bg-stone-100 hover:text-stone-700"
      >
        ×
      </button>
    </div>
  );
}

export type ConfirmRequest = {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
};

function ConfirmDialog({
  request,
  resolve,
}: {
  request: ConfirmRequest;
  resolve: (answer: boolean) => void;
}) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") resolve(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [resolve]);

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-stone-950/50 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) resolve(false);
      }}
    >
      <section
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-message"
        className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-2xl"
      >
        <div
          className={`grid size-11 place-items-center rounded-full text-lg font-bold ${request.danger ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}
          aria-hidden="true"
        >
          {request.danger ? "!" : "?"}
        </div>
        <h2 id="confirm-dialog-title" className="mt-4 text-lg font-semibold text-stone-900">
          {request.title}
        </h2>
        <p id="confirm-dialog-message" className="mt-2 text-sm leading-6 text-stone-600">
          {request.message}
        </p>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={() => resolve(false)}
            className="rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50"
          >
            {request.cancelLabel ?? "Cancel"}
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => resolve(true)}
            className={`rounded-xl px-4 py-2.5 text-sm font-semibold text-white ${request.danger ? "bg-red-700 hover:bg-red-800" : "bg-emerald-900 hover:bg-emerald-800"}`}
          >
            {request.confirmLabel ?? "Continue"}
          </button>
        </div>
      </section>
    </div>
  );
}

export function useConfirmDialog() {
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const resolver = useRef<((answer: boolean) => void) | null>(null);
  const confirm = useCallback(
    (nextRequest: ConfirmRequest) =>
      new Promise<boolean>((resolve) => {
        resolver.current = resolve;
        setRequest(nextRequest);
      }),
    [],
  );
  const resolve = useCallback((answer: boolean) => {
    setRequest(null);
    resolver.current?.(answer);
    resolver.current = null;
  }, []);
  const dialog = request ? <ConfirmDialog request={request} resolve={resolve} /> : null;
  return { confirm, dialog };
}
