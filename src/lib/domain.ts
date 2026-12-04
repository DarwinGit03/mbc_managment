export const ROLES = ["admin", "leader", "member"] as const;
export type Role = (typeof ROLES)[number];

export const MEMBER_STATUSES = ["active", "inactive", "abroad", "other"] as const;
export type MemberStatus = (typeof MEMBER_STATUSES)[number];

export const EVENT_STATUSES = ["draft", "upcoming", "ongoing", "completed", "cancelled"] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

export const INVITE_STATUSES = ["pending", "accepted", "declined", "attended"] as const;
export type InviteStatus = (typeof INVITE_STATUSES)[number];

export const MEETING_TYPES = ["prayer_meeting", "sunday_service", "gospel_hour"] as const;
export type MeetingType = (typeof MEETING_TYPES)[number];

// Status transitions are domain rules so both API handlers and UI controls can
// consult the same source when their modules are added.
export const EVENT_STATUS_TRANSITIONS: Record<EventStatus, readonly EventStatus[]> = {
  draft: ["upcoming", "cancelled"],
  upcoming: ["ongoing", "cancelled"],
  ongoing: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

export const INVITE_STATUS_TRANSITIONS: Record<InviteStatus, readonly InviteStatus[]> = {
  pending: ["accepted", "declined", "attended"],
  accepted: ["declined", "attended"],
  declined: [],
  attended: [],
};
