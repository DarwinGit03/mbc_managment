"use client";

import { useSyncExternalStore } from "react";

function subscribe() {
  return () => undefined;
}

function getClientYear() {
  return new Date().getFullYear();
}

function getServerYear() {
  return 0;
}

export function CurrentYear() {
  const year = useSyncExternalStore(subscribe, getClientYear, getServerYear);

  return <span suppressHydrationWarning>{year || ""}</span>;
}
