import type { MeetingType } from "@/lib/domain";

export const MEETING_TYPES = ["prayer_meeting", "sunday_service", "gospel_hour"] as const;

export const MEETING_LABELS: Record<MeetingType, { label: string; time: string; weekday: number }> =
  {
    prayer_meeting: {
      label: "Wednesday Prayer Meeting",
      time: "Wednesday · time not set",
      weekday: 3,
    },
    sunday_service: { label: "Sunday Service", time: "Sunday · 9:30 AM", weekday: 0 },
    gospel_hour: { label: "Sunday Gospel Hour", time: "Sunday · 5:00 PM", weekday: 0 },
  };

export function isMeetingType(value: string | null): value is MeetingType {
  return value !== null && (MEETING_TYPES as readonly string[]).includes(value);
}

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isScheduledDate(type: MeetingType, date: string): boolean {
  return (
    isIsoDate(date) &&
    new Date(`${date}T12:00:00.000Z`).getUTCDay() === MEETING_LABELS[type].weekday
  );
}
