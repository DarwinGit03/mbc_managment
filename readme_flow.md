# MBC Management: Project and User Flow

This document describes the current application flow from account creation and sign-in through each workspace. It is a maintenance map; route handlers and validation schemas remain the source of truth for implementation details.

## 1. System shape

```text
Browser pages and client workspaces
             │ same-origin JSON / multipart requests
             ▼
Next.js App Router handlers (src/app/api)
             │ validate input → authorize role/module/action → run parameterized SQL
             ▼
MySQL/MariaDB (bounded shared pool in src/lib/db.ts)
             │
             └── private files: private_uploads/profiles
                 public event posters: public/uploads/events
```

- `src/lib/domain.ts` holds shared role and lifecycle values.
- `src/lib/server/session.ts` reads sessions and enforces route access.
- `src/lib/server/module-access.ts` defines modules, permissions, and role boundaries.
- `src/lib/server/http.ts` standardizes request validation and safe API errors.
- `src/lib/api-messages.ts` keeps API error text and field labels consistent in server responses and browser messages.
- `src/lib/validation/` defines Zod request schemas.
- `src/lib/server/` contains database-backed services and reusable server operations.
- `src/app/<module>/page.tsx` loads the page; `workspace.tsx` owns its interactive client UI.
- `src/app/api/<module>/` contains the corresponding server endpoints.

## 2. Account lifecycle and access

### Create the first administrator

There is no public account signup. Configure the database and run `npm run user:create` from the project root. The script asks for account details, hashes the password, and inserts the account. Account creation after the first administrator is performed by an administrator from **Accounts & roles**, using a saved member profile and an access role.

### Sign in

1. The sign-in page sends an email or username and password to `POST /api/auth/login`.
2. The route applies IP and normalized-account rate limits, finds an active account, and compares the password with bcrypt. Unknown accounts and incorrect passwords receive the same response.
3. On success, the server creates a random session token. The browser gets an HttpOnly, SameSite=Lax cookie; the database stores only its SHA-256 hash.
4. Only one active session is allowed per account. A new successful sign-in replaces the previous browser/device session.
5. `GET /api/auth/me` returns the signed-in identity. `POST /api/auth/logout` revokes its session and clears the cookie.

### Recover a password

1. From `/login`, choose **Forgot password?** and submit the account email.
2. `POST /api/auth/password-recovery/request` applies IP and email rate limits and sends a six-digit code when an active account matches. The response is the same for matching and non-matching addresses.
3. The code is stored as a bcrypt hash, expires after five minutes, and accepts at most five guesses. The user verifies it at `POST /api/auth/password-recovery/verify`.
4. `POST /api/auth/password-recovery/reset` checks the code again, updates the password, deletes the recovery code, and revokes all active sessions.
5. The user signs in again with the new password. SMTP must be configured for recovery email delivery.

Session length is seven days. HTTPS production deployments mark the cookie Secure. Rate limits use shared database storage, so all app instances should use the same MySQL database. Configure a trusted proxy header only when the proxy strips user-supplied copies and sets the trusted value itself.

### Authorization model

Every protected API handler checks the session. Module access controls entry and reads; create, update, and delete permissions are separately checked for writes. Route-level role requirements still apply, so a user override cannot bypass administrator-only or staff-only restrictions. Custom access roles inherit a base role and have role permission grants; account-specific overrides can inherit, allow, or deny within the route's security boundary. Administrators retain unrestricted access.

The UI may hide unavailable actions, but the API is the security boundary. Add authorization checks to the handler before implementing a new page action.

## 3. Workspace flows

### Dashboard

`/dashboard` is the signed-in module launcher. It displays modules available to the account. Module links are navigation only; direct page and API access is independently protected.

### Members

- **List/search:** `/members` → `GET /api/members`.
- **Add one:** member form → `POST /api/members`.
- **Mass enrollment:** upload CSV/Excel → `POST /api/members/import`; rows are validated and duplicates checked before records are inserted.
- **Open/update:** profile at `/members/[id]` → `GET` and `PATCH /api/members/[id]`.
- **Photo:** upload/remove via `/api/members/[id]/photo`; photo reads require member-module access. Member and profile writes require write access and staff role checks.
- **Follow-up:** attendance monitoring opens a member's follow-up history at `/api/members/[id]/followups`; leaders/admins can add entries, and past entries remain in history.
- **Delete:** `DELETE /api/members/[id]` is administrator-only.

### Attendance and shepherding

- `/attendance` loads weekly attendance and monitoring data from `/api/attendance`, `/api/attendance/week`, and `/api/attendance/monitoring`.
- Staff saves attendance using `POST /api/attendance/week`; correction flows use the attendance-specific endpoints.
- Follow-up actions are stored against the member history through `/api/members/[id]/followups`.
- Shepherding type options are listed and maintained through `/api/shepherding-types`; add and delete are administrator-only.

### Sunday School

- `/sunday-school` shows monthly attendance. `GET /api/sunday-school` loads centers and student data; attendance data is loaded/saved through `/api/sunday-school/attendance`.
- `/sunday-school/students` lists and searches enrollments. `POST /api/sunday-school` enrolls a student and creates centers through `/api/sunday-school/centers`.
- Student updates/deletes use `/api/sunday-school/students/[id]`. Photo upload, viewing, and removal use `/api/sunday-school/students/[id]/photo`.
- Attendance summaries and monitoring are read-only views derived from saved attendance; staff permissions still apply to writes.

### Ministries and positions

- `/ministries` lists ministries and their members through `GET /api/ministries`.
- Add a ministry with `POST /api/ministries`; edit with `PATCH /api/ministries/[id]`; delete with `DELETE /api/ministries/[id]` (administrator-only).
- Position titles are added or changed through `/api/ministries/positions`; deletion/deactivation is administrator-only.
- The ministry workspace assigns active members to rosters and ministry leads. Server-side permission checks protect all roster changes.

### Gatherings (events)

- `/events` reads, filters, and paginates events from `GET /api/events`.
- Staff creates and updates through `POST /api/events` and `PATCH /api/events/[id]`; event deletion is administrator-only.
- Posters are uploaded/removed through `/api/events/[id]/image`. Public visibility and an optional registration URL are event fields.
- The public homepage only shows upcoming events marked public. Poster download/display and registration links are served from event data.

### Invitations and RSVP

- `/invitations` lists event invitees. Staff adds invitees through `POST /api/invitations`, updates status through `PATCH /api/invitations/[id]`, and administrators may delete.
- Staff may generate/reissue a secure invitation link using `/api/invitations/[id]/link`.
- Invitees follow `/rsvp/[token]`; `GET` validates the link and returns event details, and `POST` records the response. RSVP tokens are stored hashed and are not member accounts.

### Invite registration

- `/invite-registrations` loads invitees and history from `GET /api/invite-registrations`.
- Staff may upload a spreadsheet using `/api/invite-registrations/preview` to validate it, then submit the import. The template is provided by `/api/invite-registrations/template`.
- Manual invitee entry uses `/api/invite-registrations/manual`; duplicate checks use `/api/invite-registrations/check-duplicates`.
- A person record can be edited or merged through `/api/invite-registrations/[id]`; eligible records can be linked to a member through `/api/invite-registrations/[id]/member`.
- Each person's history is read/written through `/api/invite-registrations/[id]/history`. History removal is administrator-only.
- History types include discipleship activity and event/gathering follow-up. Discipleship activity options are managed through `/api/invite-registrations/discipleship-activities`; deletion is administrator-only.

### Prayer support

- Signed-in members and staff submit requests through `POST /api/prayers`; visitor requests use `POST /api/prayers/public` and are rate-limited.
- Staff inbox and member-visible records load through `GET /api/prayers`; request status changes use `PATCH /api/prayers/[id]`.
- Public prayer wall data is separate from private staff requests. Public comments use `POST /api/prayers/[id]/comments`; staff can remove comments through `/api/prayers/comments`.
- Public feeds must not include private requests or requester identity. Keep write limits and validation in the server route.

### Accounts and roles

- `/admin/users` is administrator-only. `GET /api/admin/users` loads accounts, member options, and access role options.
- `POST /api/admin/users` creates an account linked to a member. If SMTP is configured, the server sends temporary credentials; successful submit clears the form password.
- `PATCH /api/admin/users/[id]` changes the assigned role or account status. Self-demotion/deactivation and removal of the last active administrator are blocked by server rules.
- Individual module/action access is managed in the account access modal. Role catalog and role permission grants are managed through `/api/admin/roles` and `/api/admin/roles/[id]`.
- Never return password hashes or raw session tokens from admin APIs.

## 4. Typical record change

```text
User action
  → client validation and request
  → server session check
  → module/action and role check
  → Zod input validation
  → parameterized SQL / transaction
  → safe JSON response
  → client refreshes the relevant view and shows status
```

For any new create/update/delete flow, implement the API authorization and schema first, then connect the UI. Use transactions for related writes and explicit constraints/indexes for database invariants. Do not rely on hidden buttons, client-only role checks, or string interpolation for user-provided SQL values.

## 5. Database and deployment flow

1. Create `chms_db` with `utf8mb4` and configure `.env.local` from `.env.example`.
2. Apply migration scripts in phase order. The recent chain is Phase 37, Phase 38, Phase 39, Phase 40 for password recovery, Phase 41 for invite update timestamps, and Phase 42 for member gathering registration history. Apply earlier phase scripts required by the current feature set before them.
3. Run the app with Node.js 22.13+ using `npm run dev` locally or `npm run build` and `npm run start` for production.
4. Check `GET /api/health` for database connectivity. It does not reveal credentials or connection strings.
5. Back up MySQL and uploaded files. Profile images are private; event posters are public. Keep `.env.local`, private uploads, database dumps, and SMTP credentials out of source control.
6. In production, use a least-privilege database account, HTTPS, a trusted proxy configuration, SMTP app credentials, and an operational backup/restore plan.

## 6. Verification and safe login load check

Run static checks:

```powershell
npm run format:check
npm run lint
npm run build
```

The dedicated login check requires an active local app and disposable test accounts. It makes two invalid-credential checks and simultaneous valid sign-ins, checks unauthenticated API access and the generic credential response, verifies session rules, then logs its test sessions out. It intentionally replaces any existing session for each test account. Do not point it at real staff accounts or production accounts.

```powershell
$env:CHMS_TEST_LOGIN_IDENTIFIER = "test-account@example.invalid"
$secret = Read-Host "Dedicated test account password" -AsSecureString
$secretPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
try {
  $env:CHMS_TEST_LOGIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($secretPointer)
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($secretPointer)
}
$env:CHMS_TEST_ALLOW_SESSION_REPLACEMENT = "YES"
$env:CHMS_TEST_LOGIN_CONCURRENCY = "5"
npm run test:login-concurrency
Remove-Item Env:CHMS_TEST_LOGIN_PASSWORD
```

For a multi-user burst, prepare 2 to 25 disposable accounts and pass them as JSON. Each password is prompted without echoing it; the JSON exists in the current PowerShell process environment only until the final cleanup command:

```powershell
$testAccounts = @()
foreach ($identifier in @("load-test-01@example.invalid", "load-test-02@example.invalid")) {
  $secret = Read-Host "Password for $identifier" -AsSecureString
  $secretPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
  try {
    $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($secretPointer)
    $testAccounts += [pscustomobject]@{ identifier = $identifier; password = $password }
  } finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($secretPointer)
  }
}
$env:CHMS_TEST_LOGIN_ACCOUNTS_JSON = ConvertTo-Json -InputObject $testAccounts -Compress
$env:CHMS_TEST_ALLOW_SESSION_REPLACEMENT = "YES"
npm run test:login-concurrency
Remove-Item Env:CHMS_TEST_LOGIN_ACCOUNTS_JSON
Remove-Item Env:CHMS_TEST_ALLOW_SESSION_REPLACEMENT
```

Single-account concurrency is capped at eight; multi-user concurrency is capped at 25 to stay below the current 30-request-per-IP login window even with the two invalid-credential checks. A `429` means the configured rate limit is working or the test window already has attempts; wait for its 15-minute window before retrying. This is a controlled functional/security check, not a production capacity benchmark. For larger bursts, use an isolated staging deployment, enough disposable accounts, and monitor MySQL, application CPU, response latency, and rate-limit behavior.

## 7. Security and maintenance checklist

- Keep request validation, authorization, and SQL writes in server routes/services.
- Use parameterized SQL and transactions for multi-record changes.
- Do not trust forwarded IP headers unless the trusted proxy overwrites them.
- Keep passwords, reset values, session cookies, and personal records out of logs.
- Keep public event/prayer data separate from private member and prayer records.
- Add an authorization check for every new API method; test direct URL/API access as well as UI visibility.
- Remove dead code only after confirming it has no route, migration, UI, or compatibility references.
- Update this file when a module gains a route, permission, or user-visible lifecycle step.

## 8. Directory list conventions

- Use the shared `TABLE_PAGE_SIZE` value from `src/lib/table-config.ts` for record lists. The current standard is 10 rows per page.
- Order mutable records by `updated_at DESC`, then `created_at DESC` and `id DESC` when those columns exist. Use the created timestamp for records without an update timestamp.
- After a successful create or update, refresh the directory so the newest record appears first. Keep filters and pagination behavior consistent with the shared `Pagination` component.
- Keep fixed attendance grids and permission matrices usable as grids; paginate their record rows with the same 10-row standard when the list grows.
- Sunday School can sync from its configured single sheet. Members can sync from up to 10 private sheets listed in `MEMBERS_GOOGLE_SPREADSHEET_IDS`, separated by commas or line breaks, using a shared `MEMBERS_GOOGLE_SHEET_RANGE`.
- Google Sheet sync matches existing members by email, then name and birthday, then an unambiguous full name. Empty optional cells preserve saved member values; new rows are added and changed rows are updated.
