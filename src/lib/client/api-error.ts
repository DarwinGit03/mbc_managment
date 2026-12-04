export interface ApiErrorPayload {
  error?: unknown;
  message?: unknown;
  details?: unknown;
}

const ERROR_MESSAGES: Record<string, string> = {
  invalid_json: "The request data could not be read. Please try again.",
  invalid_request: "Please check the information you entered and try again.",
  invalid_query: "The search or filter values are invalid. Please review them and try again.",
  invalid_credentials: "That email or username and password combination did not match.",
  internal_error: "Something went wrong on our side. Please try again.",
  not_found: "The requested record could not be found.",
  member_not_found: "The selected member could not be found.",
  inviter_not_found: "The selected inviter could not be found. Choose a person from the list.",
  position_not_found: "The selected position could not be found. Refresh the page and try again.",
  email_already_exists: "That email address is already used by another member.",
  account_already_exists: "This member already has an account, or the username is already taken.",
  invalid_week_start: "Choose a Monday to start the attendance week.",
  invalid_service_date: "Choose a date that matches the selected service day.",
  invalid_status: "Choose one of the available statuses.",
  inactive_or_unknown_member:
    "One or more selected members are inactive or could not be found. Refresh the list and try again.",
  active_members_only: "Only active members can be assigned here.",
  duplicate_members: "A member was selected more than once. Remove the duplicate and try again.",
  ministry_name_exists: "A ministry with that name already exists.",
  position_name_exists: "That position already exists.",
  ministry_in_use: "This ministry still has records attached to it and cannot be removed yet.",
  guest_already_invited: "That email already has an invitation for this event.",
  event_not_found: "The selected event could not be found.",
  event_not_open_for_invitations: "Invitations can only be created for upcoming or ongoing events.",
  invalid_status_transition: "That status change is not allowed. Refresh the record and try again.",
  invalid_time_range: "The end time must be later than the start time.",
  rsvp_closed: "RSVPs are closed for this event.",
  rsvp_already_final: "Your RSVP has already been recorded.",
  invitation_not_found: "This invitation link is invalid or has been removed.",
  last_active_admin: "At least one active admin account must remain enabled.",
};

function humanFieldName(field: string): string {
  const labels: Record<string, string> = {
    identifier: "Email or username",
    email: "Email address",
    password: "Password",
    firstName: "First name",
    lastName: "Last name",
    memberId: "Member",
    memberIds: "Members",
    guestName: "Guest name",
    guestEmail: "Guest email",
    serviceDate: "Service date",
    weekStart: "Week starting",
  };
  return (
    labels[field] ??
    field
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/[._-]+/g, " ")
      .replace(/^./, (letter) => letter.toUpperCase())
  );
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
      return [field ? `${humanFieldName(field)}: ${detail.message}` : detail.message];
    });
    if (messages.length) return messages.join(" ");
  }

  if (typeof data.message === "string" && data.message.trim()) return data.message;
  if (typeof data.error === "string") return ERROR_MESSAGES[data.error] ?? fallback;
  return fallback;
}
