import { z } from "zod";

export function jsonOk<T>(data: T, status = 200): Response {
  return Response.json(data, { status });
}

export function jsonError(
  error: string,
  status: number,
  details?: { field: string; message: string }[],
): Response {
  const message = details?.length
    ? details
        .map(({ field, message: detail }) => (field ? `${fieldLabel(field)}: ${detail}` : detail))
        .join(" ")
    : (ERROR_MESSAGES[error] ??
      "The request could not be completed. Please review your information and try again.");
  return Response.json({ error, message, ...(details ? { details } : {}) }, { status });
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
  sunday_school_center_not_found: "Choose an active Sunday School center from the list.",
  sunday_school_center_exists: "A center with that name already exists.",
  invalid_month: "Choose a valid month to view Sunday School attendance.",
  invalid_sunday_school_date: "Choose a Sunday date for the attendance checklist.",
  future_sunday_school_date: "Attendance can only be recorded for today or an earlier Sunday.",
  inactive_or_unknown_student:
    "One or more selected students are inactive or could not be found. Refresh the list and try again.",
  sunday_school_student_not_found:
    "The selected student could not be found. Refresh the list and try again.",
};

function fieldLabel(field: string): string {
  if (!field) return "Request";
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
    title: "Title",
    message: "Message",
    action: "Action taken",
    actionTaken: "Action taken",
    serviceDate: "Service date",
    weekStart: "Week starting",
    status: "Status",
  };
  return (
    labels[field] ??
    field
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/[._-]+/g, " ")
      .replace(/^./, (letter) => letter.toUpperCase())
  );
}

function validationMessage(issue: z.core.$ZodIssue): string {
  if (issue.code === "invalid_type")
    return issue.input === undefined ? "is required." : "has an invalid value.";
  if (issue.code === "too_small") {
    if (issue.origin === "string")
      return `must contain at least ${issue.minimum} character${issue.minimum === 1 ? "" : "s"}.`;
    if (issue.origin === "array")
      return `must include at least ${issue.minimum} item${issue.minimum === 1 ? "" : "s"}.`;
    return `must be at least ${issue.minimum}.`;
  }
  if (issue.code === "too_big") {
    if (issue.origin === "string") return `must contain no more than ${issue.maximum} characters.`;
    return `must be no more than ${issue.maximum}.`;
  }
  if (issue.code === "invalid_format" && issue.format === "email")
    return "must be a valid email address.";
  if (issue.code === "custom") return issue.message;
  if (issue.code === "invalid_format") return "must use a valid format.";
  return "is invalid. Please review this value.";
}

export function jsonValidationError(error: z.ZodError, code = "invalid_request"): Response {
  return jsonError(
    code,
    400,
    error.issues.map((issue) => ({
      field: issue.path.join("."),
      message: validationMessage(issue),
    })),
  );
}

export async function parseJson<TSchema extends z.ZodType>(
  request: Request,
  schema: TSchema,
): Promise<{ success: true; data: z.infer<TSchema> } | { success: false; response: Response }> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { success: false, response: jsonError("invalid_json", 400) };
  }

  const result = schema.safeParse(body);
  if (!result.success) {
    return { success: false, response: jsonValidationError(result.error) };
  }

  return { success: true, data: result.data };
}
