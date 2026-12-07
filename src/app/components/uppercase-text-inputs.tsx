"use client";

import type { ChangeEvent, ReactNode } from "react";

function shouldPreserveCase(input: HTMLInputElement | HTMLTextAreaElement) {
  if (input instanceof HTMLInputElement && input.type !== "text") return true;
  if (input.dataset.preserveCase === "true") return true;

  const identifyingText = [
    input.name,
    input.id,
    input.getAttribute("aria-label") ?? "",
    input.getAttribute("placeholder") ?? "",
  ]
    .join(" ")
    .toLocaleLowerCase();

  return /email|password|username|user_name|search|query|token|url/.test(identifyingText);
}

function uppercaseInput(event: ChangeEvent<HTMLDivElement>) {
  const target = event.target;
  if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
  if (shouldPreserveCase(target)) return;

  const value = target.value.toLocaleUpperCase();
  if (value === target.value) return;

  const selectionStart = target.selectionStart;
  const selectionEnd = target.selectionEnd;
  const prototype =
    target instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
  const valueSetter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
  valueSetter?.call(target, value);

  if (selectionStart !== null && selectionEnd !== null) {
    target.setSelectionRange(selectionStart, selectionEnd);
  }
}

export function UppercaseTextInputs({ children }: { children: ReactNode }) {
  return (
    <div className="contents" onChangeCapture={uppercaseInput}>
      {children}
    </div>
  );
}
