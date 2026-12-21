import { apiErrorText, apiFieldLabel } from "@/lib/api-messages";

export interface ApiErrorPayload {
  error?: unknown;
  message?: unknown;
  details?: unknown;
}

export function apiErrorMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") return fallback;
  const data = payload as ApiErrorPayload;

  if (Array.isArray(data.details)) {
    const messages = data.details.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const detail = item as { field?: unknown; message?: unknown };
      if (typeof detail.message !== "string" || !detail.message.trim()) return [];
      const field = typeof detail.field === "string" ? detail.field : "";
      return [field ? `${apiFieldLabel(field)}: ${detail.message}` : detail.message];
    });
    if (messages.length) return messages.join(" ");
  }

  if (typeof data.message === "string" && data.message.trim()) return data.message;
  if (typeof data.error === "string") return apiErrorText(data.error, fallback);
  return fallback;
}
