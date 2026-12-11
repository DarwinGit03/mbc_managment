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
  invite_file_required: "Choose an Excel or CSV file to upload.",
  invite_file_size: "The file is empty or larger than the 5 MB upload limit.",
  invite_file_type: "Upload an Excel workbook (.xlsx or .xls) or CSV file.",
  invite_file_empty: "The selected file does not contain any registration rows.",
  invite_file_unreadable: "The file could not be read. Check the workbook and try again.",
  invite_name_header_missing: "The first row must include a First name column.",
  invite_email_already_registered:
    "One or more email addresses are already in the invite registration list.",
  invite_gathering_not_found: "Choose an available gathering and try again.",
  invite_registration_not_found: "The invitee record could not be found. Refresh and try again.",
  image_required: "Choose an event poster image to upload.",
  image_too_large: "The event poster must be 5 MB or smaller.",
  unsupported_image_type: "Choose a JPEG, PNG, or WebP image.",
  member_file_required: "Choose an Excel or CSV file to upload.",
  member_file_size: "The file is empty or larger than the 5 MB upload limit.",
  member_file_type: "Upload an Excel workbook (.xlsx or .xls) or CSV file.",
  member_file_empty: "The selected file does not contain any member rows.",
  member_file_unreadable: "The file could not be read. Check the workbook and try again.",
  member_file_rows: "Upload no more than 500 members at a time.",
  member_name_headers_missing:
    "Include First name and Last name columns, or a single Name column, in the first row.",
  member_import_invalid_rows: "Fix the highlighted rows in the spreadsheet and upload again.",
  member_import_duplicates:
    "Some rows match members already in the directory. Review the rows and upload again.",
  profile_image_required: "Choose a profile photo to upload.",
  profile_image_size: "The profile photo must be 5 MB or smaller.",
  profile_image_type: "Choose a JPEG, PNG, or WebP image.",
};

function humanFieldName(field: string): string {
  const labels: Record<string, string> = {
    identifier: "Email or username",
    email: "Email address",
    password: "Password",
    firstName: "First name",
    lastName: "Last name",
    surname: "Surname",
    memberId: "Member",
    memberIds: "Members",
    guestName: "Guest name",
    guestEmail: "Guest email",
    serviceDate: "Service date",
    weekStart: "Week starting",
    contactNumber: "Contact number",
    contactPersonNumber: "Contact person contact number",
    activityName: "Activity",
    eventId: "Gathering",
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
