# MBC Church Management System

Next.js App Router application for church member, event, and invitation management.

For the full account, permission, and module lifecycle map, see [readme_flow.md](./readme_flow.md).

## Local setup

Use Node.js 22.13 or newer (the project pins the Node 22 line in `.nvmrc`). Start the XAMPP MySQL/MariaDB service, then create the local database:

```sql
CREATE DATABASE chms_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

Copy `.env.example` to `.env.local` and set the connection values for your XAMPP instance. This XAMPP installation uses port `3307`; other installations may use `3306`. Keep `.env.local` out of version control.

For production, use a dedicated MySQL account with only the permissions the app needs; production startup rejects the `root` account and missing database credentials. Serve the site over HTTPS so session cookies are marked `Secure`. If the app is behind a reverse proxy and you need IP-based rate limits, configure `TRUSTED_PROXY_IP_HEADER` only when that proxy removes client-provided copies and writes its own `x-forwarded-for` or `x-real-ip` value. Without a trusted proxy header, the limiter uses a shared fallback bucket rather than trusting spoofable client headers.

Install dependencies and run the app:

```bash
npm install
npm run dev
```

Visit `http://localhost:3000/api/health`. A healthy response is `{"status":"ok","database":"connected"}`. Connection details are intentionally omitted from error responses.

## Phase 0 foundation

- `src/lib/domain.ts` is the shared source for roles and member, event, and invite statuses and lifecycle transitions.
- `src/types/chms.ts` contains the shared domain record types.
- `src/lib/db.ts` creates one bounded MySQL pool and reuses it through development hot reloads.
- `src/app/api/health/route.ts` checks the configured database with a lightweight query.

The pool is shared because each hot reload or request should reuse a small set of MySQL connections instead of opening a new pool and exhausting the server. Status values are centralized so SQL/API/UI code can share the same vocabulary as later phases are added.

## API validation and error messages

Define request body rules with a Zod schema in `src/lib/validation/` and pass it to `parseJson()` from `src/lib/server/http.ts`. This shared handler returns the stable `error` code for programmatic handling, a readable `message`, and `details` containing the field name and actionable explanation. For query-string schemas, use `jsonValidationError(parsed.error, "invalid_query")` so query and body validation share the same message style. For manual validation failures, include field-specific `details` in `jsonError()` when possible.

In client components, use `apiErrorMessage(responseData, fallback)` from `src/lib/client/api-error.ts` when handling a failed API response. It shows field details first, then the server message, then a safe message for known error codes. Do not display `responseData.error` directly; it is a stable code such as `invalid_request`, not user-facing copy. Keep authentication failures generic so the UI does not reveal whether an email or username exists.

## Branding and appearance

The shared church logo is stored at `public/mbc-logo.jpg` and rendered with `BrandLogo`. The main theme colors are defined in `src/app/globals.css`, using the logo's navy blue with yellow as a restrained accent. `ThemeProvider` offers app-wide Light and Dark appearance choices and saves the selection in browser storage.

## Phase 1: authentication

Run the schema in `database/phase1-auth.sql` using phpMyAdmin or the XAMPP MySQL console. This creates `users` and `sessions`; it does not create a default password. To create the first user interactively, run:

```bash
npm run user:create
```

The script asks for the email, username, display name, role, and password, hashes the password with bcrypt, and inserts it with a parameterized query. There is no public registration endpoint, so a visitor cannot promote themselves to admin.

The API routes are `POST /api/auth/login`, `POST /api/auth/logout`, and `GET /api/auth/me`. Login accepts JSON shaped like `{ "identifier": "email or username", "password": "..." }`. Its opaque session token is sent only as an HttpOnly, SameSite=Lax cookie (and Secure in production); the database stores only the SHA-256 hash of that token. `requireSession()` reads and validates the cookie on the server, and accepts an optional allowed-role list for protected routes. `GET /api/admin/health` is a small admin-only route to demonstrate that boundary (`401` without a session and `403` for a signed-in non-admin).

The current API is a same-origin, cookie-authenticated API for this web app; it is not an external-app API contract. Do not enable wildcard CORS or share a staff session cookie with another app. For server-to-server integration, add a separately versioned API with revocable, hashed credentials, explicit scopes, and audit logging; keep browser clients behind their own backend so credentials are never embedded in client-side code.

## Phase 2: member directory

Run `database/phase2-members.sql` against `chms_db` after Phase 1. It creates the `members` table with a unique optional email, indexed status/name fields, and timestamps. The protected `/members` page is available to admins and leaders; members cannot browse the full directory. `GET` and `POST /api/members` support listing and creating records, while `/api/members/[id]` supports reading and editing. Only admins can delete records. Search and status filters are applied with parameterized SQL, and request bodies are validated before writes.

Open `http://localhost:3000/members` while signed in as an admin or leader to manage the directory.

## People profile dates

After the earlier database phases, run `database/phase6-member-profiles.sql`, then `database/phase7-people-dates.sql`, `database/phase8-editable-saved-date.sql`, `database/phase9-automatic-saved-date.sql`, `database/phase10-manual-saved-date.sql`, `database/phase11-api-rate-limits.sql`, and `database/phase12-member-created-by.sql`. Phase 7 removes the first-visit field and stores Ã¢â‚¬Å“Member sinceÃ¢â‚¬Â as a year. Phase 10 restores Ã¢â‚¬Å“Date savedÃ¢â‚¬Â as a manually selected date, using the same date picker as Ã¢â‚¬Å“Date baptizedÃ¢â‚¬Â; it is blank until staff selects a date.

Phase 11 creates the shared MySQL storage used for API rate limits. Login is limited to 30 attempts per IP and 10 per account per 15-minute window; RSVP updates are limited to 20 per invitation token per 15 minutes; prayer submissions are limited to 30 per IP and 5 per signed-in account per 10 minutes. Requests over the limit receive HTTP 429 with a `Retry-After` header. The limiter stores only SHA-256 hashes of its keys.

Phase 12 records the signed-in admin or leader who created each People record. The creator remains available in the database and is shown in the directory; the profile form does not display it. Older records remain Ã¢â‚¬Å“Not recordedÃ¢â‚¬Â because their creator was not captured previously.

## Phase 3: event management

Run `database/phase3-events.sql` against `chms_db` after the earlier phases. Admins and leaders can open `/events` to search, filter, create, and edit events. Admins can delete events. Event status changes follow `EVENT_STATUS_TRANSITIONS`; completed and cancelled events are terminal. Event times are accepted with an explicit timezone and stored using a UTC convention.

## Phase 4: account roles and prayer support

Run `database/phase4-roles-prayers.sql` against `chms_db`. In `/admin/users`, admins can create accounts and assign the `admin`, `leader`, or `member` role, change roles, and disable or re-enable accounts. The last active admin cannot be demoted or disabled. Leaders can manage member and event records but cannot manage account roles or delete those records. Members can view published church events. All signed-in roles can submit private prayer requests; members see only their own requests, and leaders and admins can read the prayer inbox. Only admins can change request status.

## Phase 5: invitations for non-members

Run `database/phase5-invitations.sql` against `chms_db`. Admins and leaders can record a guest name and optional email for an upcoming or ongoing event, then share a secure RSVP link that does not require a member account. The guest link allows the invitee to accept or decline; staff can record attendance. Only a SHA-256 hash of each link token is stored, and staff can generate a replacement link if needed. Status transitions use `INVITE_STATUS_TRANSITIONS`; only admins can remove invitation records. The app does not send email, so officials share the generated link themselves.

## Phase 13: attendance and member follow-up

Run `database/phase13-member-attendance.sql` after Phase 12. Admins and leaders can open `/attendance` to record Wednesday Prayer Meeting and both Sunday services from one weekly checklist. Each service can be selected or skipped independently; skipped services do not create sessions or count as absences. Only finalized sessions affect consecutive missed counts. For Sunday monitoring, attending either Sunday service counts as attended; a missed Sunday is counted only when both Sunday roll calls are finalized and the member is absent from both. Active members are included in new roll calls; historical records remain available if a person later becomes inactive. Tracking begins when Phase 13 is deployed and is not backfilled. The Attendance monitoring table has a Follow-up action for each member, with an append-only history showing the action, recording staff member, date, and optional next follow-up date. Member accounts cannot access attendance or staff follow-up APIs.

Run `database/phase14-member-statuses.sql` after Phase 13 to use the member statuses Active, Inactive, Abroad, and Other. Existing Visitor records are moved to Other. New member records default to Active.

## Staff dashboard and member demographics

Run `database/phase15-member-demographics.sql` after Phase 14. Member profiles can then store an optional age group (Youth or Adult) and gender. The staff dashboard overview is opened from a button on `/dashboard`; it shows member counts by status and age group, the recorded gender breakdown, and active ministry count.

## Linked accounts, usernames, and optional email delivery

Run `database/phase16-linked-member-accounts.sql` after Phase 15. Admins create accounts by selecting a saved member; the profile supplies the person's name and email. Each member can have one linked account. A username is suggested from their name and can be used alongside an email address to sign in. Existing users receive a temporary `user_<id>` username during migration.

Temporary credentials can be sent by SMTP when configured. Copy the SMTP settings in `.env.example` into `.env.local`, then fill them using your email provider's SMTP host, port, sender address, and app password. Keep these values only in `.env.local`; never commit them. If SMTP is not configured or an account has no email, the admin must give the temporary password privately. Restart the dev server after editing environment variables.

## Per-account module access

Run `database/phase37-user-module-access.sql` after Phase 36, `database/phase38-single-session-and-module-actions.sql` after Phase 37, and `database/phase39-role-permission-catalog.sql` after Phase 38 before deploying the current access controls. Phase 39 adds named access roles and their permission grants. In **Accounts & roles**, administrators assign an access role to each account; **Manage roles and permissions** opens the role catalog and permission matrix. Custom roles start from Leader or Member defaults and can narrow those defaults. System roles are fixed. Existing individual module/action overrides remain available from an account's **Modules** action and take precedence over that account's role grants. Changing an account's assigned role clears those individual overrides. Role grants and individual overrides are bounded by existing route and action checks, so they cannot promote a member into staff-only or administrator operations. Admin accounts remain unrestricted. Phase 38 clears existing sessions and adds a unique active-session constraint, so every account must sign in again after it is applied. Each successful sign-in replaces that account's previous browser/device session. Run Phase 39 before starting the updated app because session reads now require an active access role.

When an admin creates an account from a saved member, the login email comes from that member's profile. If SMTP is configured, the app sends the temporary credentials to that address. The account form clears its password field after successful creation; if email is unavailable, the admin must securely share the password they entered before submitting.

## Password recovery

Apply `database/phase40-password-recovery.sql` after Phase 39 before deploying password recovery. The public **Forgot password?** flow sends a six-digit email code, expires it after five minutes, allows at most five guesses per code, and rate-limits code requests and checks. Responses do not confirm whether an email belongs to an account. A successful reset revokes all active sessions. SMTP must be configured in `.env.local`; never commit SMTP credentials.

## Ministries and church positions

Run `database/phase17-ministries-and-positions.sql` after Phase 16. This creates searchable ministry and position catalogs and migrates existing position text into the catalog. Admins and leaders can add ministries and set a member as each ministry's head. Admins can remove ministries and activate or deactivate position titles. Member profiles can select a church position.

Run `database/phase18-remove-member-ministry.sql` after Phase 17 to remove the old ministry assignment from `members`. This does not remove ministries or their designated leaders. The creator fields remain in the database; the member profile no longer displays the creator name.

Run `database/phase19-ministry-members.sql` after Phase 18 to create ministry rosters. A member can belong to multiple ministries; roster membership is stored in `ministry_members` and can be edited from the Ministries workspace.

Run `database/phase20-active-ministry-members.sql` after Phase 19 to remove any existing roster links to non-active members. Only active members can be added to a ministry roster; the Ministries workspace shows a View action for the roster and opens ministry and position management in dialogs.

The Attendance workspace shows the active roster total and PM, WS, and GH present counts for the selected Monday-to-Sunday week. Changing its week date updates the dates and counts together.

## Sunday School

Run `database/phase21-sunday-school.sql` after Phase 20 to create Sunday School centers, student enrollments, and attendance records. Admins and leaders can open `/sunday-school` to view a selected month's Sundays as checklist columns and `/sunday-school/students` to enroll students, add centers, and manage the student list. The attendance page includes a center-by-week summary. Monitoring ranks active students by attendance rate using only Sundays with a saved checklist; unchecked students count absent after a checklist is saved. Future dates cannot be finalized. Member accounts cannot access the module or its APIs.

The Students & enrollment page supports CSV/Excel enrollment and a one-click Google Form response sync. For private sync, enable the Google Sheets API, create a service account with read-only access, and share the response sheet with the service account email as Viewer. Add `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`, `SUNDAY_SCHOOL_GOOGLE_SPREADSHEET_ID`, and (optionally) `SUNDAY_SCHOOL_GOOGLE_SHEET_RANGE` to `.env.local`, then restart the app. Use the ID from the sheet URL and the exact response tab name, such as `Form Responses 1!A:Z`. The form headers must include First name, Last name, and Center; Birthday, Guardian/Contact Person, and Contact Number are optional. Center answers must match active center names. Sync skips existing students with the same name and center and reports the number skipped. Keep the service account key private and out of source control. The manual spreadsheet upload remains available.

Run `database/phase32-member-and-student-profile-images.sql` after Phase 31. Admins and leaders can upload a member list from the Members page using CSV or Excel (`.csv`, `.xlsx`, or `.xls`), with up to 500 records per import. The first row must contain `First name` and `Last name`, or a `Name` column; email, contact number, birthday, address, and status are optional. The import validates every row and checks existing email/name-and-birthday duplicates before saving any rows. A downloadable CSV template is available in the upload dialog. Member and Sunday School student profiles can use a camera or select an image (JPEG, PNG, or WebP, up to 5 MB). Profile photos are stored outside `public` and served through authenticated staff-only routes. Keep `private_uploads/profiles` writable and include it in private backups; files on local disk must be copied when moving the app to another server.

Member Google Sheets sync accepts an optional `Member ID` column. New members receive a stable five-digit Church Number / User ID such as `00123`, based on the generated member record ID. Sync matches this ID first and verifies the submitted first and last names before updating; rows with unknown IDs or mismatched names are skipped. Without an ID, sync continues to match by email, birthday and name. Member forms check names and email addresses against existing records, and admins or leaders can optionally email the five-digit ID from either the add or edit form when SMTP is configured.

## Public church homepage and visitor prayer requests

Run `database/phase27-public-homepage-and-prayer.sql` after Phase 26, then run Phases 28 and 29 in order. The public homepage shows only upcoming events that staff explicitly mark with “Show on public homepage”; existing events remain private by default. Event posters accept JPEG, PNG, and WebP images up to 5 MB and are saved under `public/uploads/events`. Keep that folder writable by the app and include uploaded files in deployment backups. Events can include a validated HTTP/HTTPS registration link. Configure optional church details in `.env.local` using the `CHURCH_*` values in `.env.example`. Visitor prayer requests are rate-limited, include a bot honeypot, and are private by default. Public requests are displayed on the homepage immediately after submission; names are never shown in the public feed. Private requests appear in the signed-in staff prayer inbox. Visitors can leave their name blank; public member search is intentionally not available. In production, configure the trusted proxy IP header before enabling the public prayer form.

## Phase 43: recycle bin

Run `database/phase43-recycle-bin.sql` once after Phase 42. Admins can open `/admin/recycle-bin` from Accounts & roles to restore deleted members, events, invitees and history, event registrations, prayer requests, ministries, and Sunday School students. Records remain recoverable for 30 days; expired records are permanently purged when an admin opens or uses the recycle bin.

## Phase 44: storage library

Run `database/phase44-storage.sql` once after Phase 43. The Storage module contains Special Number videos and sermon topics. Admins and leaders can manage items; members can view them. Uploaded MP4 and WebM videos are kept outside the public web directory under `private_uploads/storage` and streamed only to signed-in users with Storage access. Include `private_uploads/storage` in deployment backups. Deleted items remain recoverable in the admin recycle bin for 30 days.

## Phase 45: Storage folders and sermon catalogs

Run `database/phase45-storage-catalogs.sql` once after Phase 44. This adds video folders, singers, sermon meeting types, and sermon series. The type choices are Prayer Meeting, Sunday Service, and Gospel Hour. Folder and series names can be added from the Storage item form.

## Phase 46: database-managed sermon types

Run `database/phase46-storage-sermon-types.sql` once after Phase 45. Sermon types are stored as Storage options and can be added from the sermon topic form. Storage rejects duplicate video entries by song title, singers, and date, and duplicate sermon topics by topic, type, series, speaker, and date; when it finds a match, it displays the existing item.
