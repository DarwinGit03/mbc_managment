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
  shepherding_type_exists: "That shepherding type already exists.",
  shepherding_type_not_found: "Choose an available shepherding type and try again.",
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
  sunday_school_file_required: "Choose an Excel or CSV file to upload.",
  sunday_school_file_size: "The file is empty or larger than the 5 MB upload limit.",
  storage_title_required: "Enter a title for this storage item.",
  storage_url_invalid: "Enter a valid HTTPS link.",
  storage_video_required: "Choose a video file or enter a video link.",
  storage_video_size: "Choose a video smaller than the 100 MB upload limit.",
  storage_video_type: "Upload an MP4 or WebM video file.",
  storage_item_not_found: "The storage item could not be found. Refresh and try again.",
  storage_collection_exists: "That folder, series, or type name already exists.",
  sunday_school_file_type: "Upload an Excel workbook (.xlsx or .xls) or CSV file.",
  sunday_school_file_empty: "The selected file does not contain any student rows.",
  sunday_school_file_unreadable: "The file could not be read. Check the workbook and try again.",
  sunday_school_file_rows: "Upload no more than 500 students at a time.",
  sunday_school_name_headers_missing:
    "Include First name, Last name, and Center columns in the first row.",
  sunday_school_import_invalid_rows:
    "Fix the highlighted rows in the spreadsheet and upload again.",
  sunday_school_import_duplicates:
    "Some rows match students already enrolled. Review the rows and upload again.",
  sunday_school_google_not_configured:
    "Google Sheets sync is not configured yet. Ask the administrator to add the private sheet settings.",
  sunday_school_google_sync_failed:
    "The Google Sheet could not be read. Check the sheet sharing and sync settings, then try again.",
  sunday_school_google_sheet_not_found:
    "Google could not find the configured spreadsheet. Copy the exact link from Google Sheets and check the spreadsheet ID in .env.local.",
  sunday_school_google_access_denied:
    "Google denied access to the spreadsheet. Enable the Google Sheets API and share the sheet with the configured service account as Viewer.",
  sunday_school_google_range_invalid:
    "The response tab or cell range is invalid. Check SUNDAY_SCHOOL_GOOGLE_SHEET_RANGE in .env.local.",
  invite_file_required: "Choose an Excel or CSV file to upload.",
  invite_file_size: "The file is empty or larger than the 5 MB upload limit.",
  invite_file_type: "Upload an Excel workbook (.xlsx or .xls) or CSV file.",
  invite_file_empty: "The selected file does not contain any registration rows.",
  invite_file_unreadable: "The file could not be read. Check the workbook and try again.",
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
  member_google_not_configured:
    "Member Google Sheets sync is not configured. Add one or more spreadsheet IDs to MEMBERS_GOOGLE_SPREADSHEET_IDS in .env.local.",
  invite_google_not_configured:
    "Invite Google Sheets sync is not configured. Add one or more spreadsheet IDs to INVITE_GOOGLE_SPREADSHEET_IDS in .env.local.",
  member_google_sync_failed:
    "The member Google Sheet could not be read. Check the sheet sharing and sync settings, then try again.",
  member_google_sheet_not_found:
    "Google could not find one of the configured member spreadsheets. Check its ID in .env.local.",
  member_google_access_denied:
    "Google denied access to one of the member spreadsheets. Share every sheet with the configured service account as Viewer.",
  member_google_range_invalid:
    "The member response tab or cell range is invalid. Check MEMBERS_GOOGLE_SHEET_RANGE in .env.local.",
  member_google_headers_missing:
    "Each member sheet must include First name and Last name columns in its first row.",
  member_google_record_type_invalid:
    "Record type must be Member or Invite. Blank values are treated as Member.",
  invite_google_invalid_rows:
    "One or more Invite rows have invalid values. Check names, email, phone, birthday, and contact fields.",
  member_google_invalid_rows:
    "One or more member rows have invalid values. Check email, phone, birthday, and status fields in the configured sheets.",
  member_google_ambiguous_records:
    "A full name appears more than once without an email or birthday. Add an email or birthday to distinguish those members before syncing.",
  member_google_invalid_member_id:
    "Enter a five-digit Church Number / User ID, or its numeric value from Google Sheets.",
  member_google_member_id_duplicate:
    "The same Member ID is listed with different names. Check the response sheet before syncing.",
  profile_image_required: "Choose a profile photo to upload.",
  profile_image_size: "The profile photo must be 5 MB or smaller.",
  profile_image_type: "Choose a JPEG, PNG, or WebP image.",
  image_required: "Choose an event poster image to upload.",
  image_too_large: "The event poster must be 5 MB or smaller.",
  unsupported_image_type: "Choose a JPEG, PNG, or WebP image.",
  invite_name_header_missing: "The first row must include a First name column.",
  invite_email_already_registered:
    "One or more email addresses are already in the invite registration list.",
  invite_gathering_not_found: "Choose an available gathering and try again.",
  invite_registration_not_found: "The invitee record could not be found. Refresh and try again.",
  invite_already_member: "This invitee is already linked to a member record.",
  invite_surname_required_for_member:
    "Add the person's surname before creating their member record.",
  invite_email_member_exists:
    "A member already uses this email address. Check the Members list before creating another record.",
  invite_already_uploaded:
    "This invitee already has an invitation record for the selected gathering and date.",
  invite_merge_target_invalid: "Choose a different invitee to merge this duplicate into.",
  invite_merge_target_not_found: "The selected invitee could not be found. Refresh and try again.",
  invite_merge_members_conflict:
    "These invitee records are linked to different member records, so they cannot be merged.",
  invite_duplicate_name_requires_merge:
    "Another invitee already has this name. Select that record in the merge field to combine the histories.",
  member_merge_target_invalid: "Choose a different member to keep the merged record.",
  member_merge_account_conflict:
    "Both member records are linked to separate sign-in accounts. Unlink one account before merging them.",
  public_prayer_unavailable:
    "Prayer requests are temporarily unavailable. Please contact the church directly.",
  prayer_comment_not_found:
    "This comment is no longer waiting for approval. Refresh the review list and try again.",
  recovery_unavailable:
    "Password recovery is temporarily unavailable. Please contact the church administrator.",
  recovery_code_invalid: "That code is invalid or expired. Request a new code and try again.",
};

const FIELD_LABELS: Record<string, string> = {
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
  title: "Title",
  message: "Message",
  action: "Action taken",
  actionTaken: "Action taken",
  serviceDate: "Service date",
  weekStart: "Week starting",
  status: "Status",
  contactNumber: "Contact number",
  contactPersonNumber: "Contact person contact number",
  activityName: "Activity",
  eventId: "Gathering",
};

export function apiErrorText(code: string, fallback: string): string {
  return ERROR_MESSAGES[code] ?? fallback;
}

export function apiFieldLabel(field: string): string {
  if (!field) return "Request";
  return (
    FIELD_LABELS[field] ??
    field
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/[._-]+/g, " ")
      .replace(/^./, (letter) => letter.toUpperCase())
  );
}
