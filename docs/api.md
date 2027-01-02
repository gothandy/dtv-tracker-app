# API Reference

All endpoints are prefixed with `/api`. Auth routes (`/auth/...`) are listed at the bottom.

## Access Levels

| Level | Who |
|---|---|
| **Public** | No login required |
| **Trusted** | Microsoft session with Profile **`User`** link — Check In or Admin |
| **Check In+** | Check In or Admin (check-in tier APIs) |
| **Admin** | Admin only |
| **Admin / API key** | Admin session or `X-Api-Key` header (scheduled sync) |
| **SS (own)** | Self-service login restricted to own data; handler enforces ownership |

Self-service users get the **Public** GET allowlist plus their own profile (`/profiles/:slug` with numeric suffix), own entry detail, and own upload context. All other routes return 403.

---

## Stats & Config

| Endpoint | Method | Access | Description |
|---|---|---|---|
| `/api/health` | GET | Trusted | Health check |
| `/api/stats` | GET | Public | Dashboard statistics (current + last FY) |
| `/api/stats/history` | GET | Public | Historical stats by FY |
| `/api/config` | GET | Trusted | App configuration (SharePoint site URL) |
| `/api/cache/clear` | POST | Admin | Clear all server-side caches |
| `/api/cache/stats` | GET | Trusted | Cache hit/miss statistics |

## Groups

| Endpoint | Method | Access | Description |
|---|---|---|---|
| `/api/groups` | GET | Public | All groups with regulars count |
| `/api/groups` | POST | Admin | Create new group |
| `/api/groups/:key` | GET | Public | Group detail with sessions and stats |
| `/api/groups/:key` | PATCH | Admin | Update group |
| `/api/groups/:key` | DELETE | Admin | Delete group |

## Sessions

| Endpoint | Method | Access | Description |
|---|---|---|---|
| `/api/sessions` | GET | Public | All sessions with calculated hours and registrations |
| `/api/sessions` | POST | Check In+ | Create new session; optional `eventbriteEventId` links it to an Eventbrite event |
| `/api/sessions/export` | GET | Admin | Export this FY sessions as CSV |
| `/api/sessions/refresh-stats` | POST | Admin / API key | Bulk refresh pre-computed stats for all sessions |
| `/api/sessions/bulk-tag` | POST | Admin | Apply taxonomy terms to multiple sessions |
| `/api/sessions/bulk-project` | POST | Admin | Set project lookup on multiple sessions (`projectId: number \| null`) |
| `/api/sessions/bulk-media-public` | POST | Admin | Mark all media in selected session folders as public |
| `/api/sessions/:group/:date` | GET | Public | Session detail with entries |
| `/api/sessions/:group/:date` | PATCH | Check In+ | Update session (name, description, date, cover) |
| `/api/sessions/:group/:date` | DELETE | Admin | Delete session |
| `/api/sessions/:group/:date/entries` | POST | SS (own) / Check In+ | Register a volunteer for a session |
| `/api/sessions/:group/:date/add-regulars` | POST | Admin | Bulk add regulars as entries |
| `/api/sessions/:group/:date/refresh` | POST | Check In+ | Refresh session entries and check Eventbrite configuration. Process consent using the shared booking rules. |
| `/api/sessions/:group/:date/stats` | POST | Check In+ | Recompute and save stats for a single session |
| `/api/sessions/:group/:date/unchecked-entries` | DELETE | Check In+ | Remove all unchecked entries from a session |

## Entries

Volunteer attendance records are personal data. The list endpoint is Admin-only. Self-service users can only access their own entry by ID.

| Endpoint | Method | Access | Description |
|---|---|---|---|
| `/api/entries` | GET | Admin | All entries across all sessions |
| `/api/entries/bulk` | POST | Admin | Bulk add entries for selected profiles to a future session (skips profiles with any existing entry) |
| `/api/entries/recent` | GET | Trusted | Recent entries |
| `/api/entries/refresh-stats` | POST | Admin | Bulk refresh entry stats |
| `/api/entries/:id` | GET | SS (own) / Trusted | Entry detail with FY hours |
| `/api/entries/:id` | PATCH | Check In+ | Update entry (check-in, hours, notes) |
| `/api/entries/:id` | DELETE | SS (own) / Admin | Delete entry |
| `/api/entries/:id/upload-context` | GET | SS (own) / Trusted | Volunteer name and session context for upload page |
| `/api/entries/:id/photos` | POST | SS (own) / Check In+ | Upload photos to entry |
| `/api/entries/:id/notify` | POST | Check In+ | Send a Session email template to the entry's volunteer: `{ templateId, preview? }`. `{ check: true }` only checks the recipient may be emailed (403 if not), sending nothing |

## Profiles

Volunteer profiles contain PII (name, email). Listing and export are restricted to Trusted users. Self-service users can access their own profile only.

| Endpoint | Method | Access | Description |
|---|---|---|---|
| `/api/profiles` | GET | Trusted | All profiles with FY stats |
| `/api/profiles` | POST | Check In+ | Create new profile |
| `/api/profiles/export` | GET | Admin | Export profiles as CSV |
| `/api/profiles/refresh-stats` | POST | Admin / API key | Bulk refresh pre-computed stats for all profiles |
| `/api/profiles/records/options` | GET | Trusted | Record Types and their configured States |
| `/api/profiles/:slug` | GET | SS (own) / Trusted | Profile detail with entries and group hours |
| `/api/profiles/:slug` | PATCH | Check In+ | Update profile |
| `/api/profiles/:slug` | DELETE | Admin | Delete profile (only if no entries) |
| `/api/profiles/:slug/regulars` | POST | Check In+ | Add as regular to group |
| `/api/profiles/:slug/transfer` | POST | Admin | Transfer entries between profiles |
| `/api/profiles/:id/records` | POST | Admin | Create consent/governance record |
| `/api/profiles/:id/consent` | POST | SS (own) / Check In+ | Submit Privacy and Photo consent answers |

## Records

[Records](features/records.md) hold personal data. General Record editing is Admin-only. The consent form uses its own endpoint and permissions. Send `privacyConsent: true`, a boolean `photoConsent`, the selected Profile `email`, current `terms` and a UUID `submissionId`. Reuse the UUID only for a retry of that submission. See [consent](features/records.md#consent) for item identity and [audit rules](features/records.md#decisions-and-audit) for the distinction between decisions and metadata corrections.

| Endpoint | Method | Access | Description |
|---|---|---|---|
| `/api/records` | GET | Admin | Individual Records for the Records list |
| `/api/profiles/:id/records` | POST | Admin | Add an item to a Profile |
| `/api/records/export` | GET | Admin | Tools summary CSV by Profile and Type |
| `/api/records/bulk` | POST | Admin | Bulk create or update records |
| `/api/profiles/bulk-email` | POST | Admin | Send a Profile email template to the selected profiles: `{ profileIds, templateId, preview? }` |
| `/api/records/:id` | PATCH | Admin | Update record |
| `/api/records/:id` | DELETE | Admin | Delete record |

Add creates a new item. PATCH targets the selected ID, including an older item. Pass `intent: "decision"` and a UK calendar `date` for a new decision, including a same-State confirmation. Pass `intent: "correction"` to fix saved facts, including an erroneous State. A correction retains the previous date unless supplied. For clients omitting intent, changing the State means a decision and editing other details means a correction.

Bulk Add validates the entire selection before it starts writing. Each distinct Profile with no matching item requires a valid new Record. A single matching item receives the State and Date while keeping its details. For [Charity Membership](features/records/examples.md#charity-membership), a fresh application or rejoining is a new item. Preserve earlier periods. Accept records the application. Only Approve establishes membership. Multiple matching items require individual selection. Validation errors identify the Profile. SharePoint writes are separate operations, so a failure during persistence may leave earlier items saved.

## Regulars

| Endpoint | Method | Access | Description |
|---|---|---|---|
| `/api/regulars/:id` | PATCH | Check In+ | Update regular assignment |
| `/api/regulars/:id` | DELETE | Check In+ | Remove regular assignment |

## Taxonomy

| Endpoint | Method | Access | Description |
|---|---|---|---|
| `/api/tags/taxonomy` | GET | Public | Full term store tree (term labels, GUIDs, hierarchy) |
| `/api/tags/hours-by-taxonomy` | GET | Public | Hours aggregated by term with ancestor rollup |

Session terms are read from the `metadata` field in `GET /api/sessions/:group/:date` and written via `PATCH /api/sessions/:group/:date` (`metadataTags` body field). Bulk application across multiple sessions uses `POST /api/sessions/bulk-tag`.

## Media

GET endpoints are public, but `name` and `webUrl` fields (which contain the uploader's filename and therefore PII) are stripped from public responses. Write operations require Check In+.

| Endpoint | Method | Access | Description |
|---|---|---|---|
| `/api/media` | GET | Public | List media files in a session folder (`?groupKey=&date=`) |
| `/api/media/counts` | GET | Public | Batch photo counts by session folder |
| `/api/media/:itemId/download` | GET | Public | Download a media file |
| `/api/media/:itemId/stream` | GET | Public | Stream a media file (video playback) |
| `/api/media/:itemId` | PATCH | Check In+ | Update media item metadata |
| `/api/media/:itemId` | DELETE | Admin | Delete media item |

## Eventbrite Sync

The booking behaviour below is the [agreed design](features/eventbrite.md#nightly-sync). Check [#331](https://github.com/gothandy/dtv-tracker-app/pull/331) for implementation status before testing a deployed build.

All write endpoints also accept `X-Api-Key` authentication for the scheduled Azure Logic App sync.

| Endpoint | Method | Access | Description |
|---|---|---|---|
| `/api/eventbrite/nightly-update` | POST | Admin / API key | Full nightly run: sync, stats refresh, backup, cache warmup |
| `/api/eventbrite/sync-sessions` | POST | Admin / API key | Sync Eventbrite events → sessions |
| `/api/eventbrite/sync-attendees` | POST | Admin / API key | Process each booking with its Profile, Entry and consent answers for today and future sessions. |
| `/api/eventbrite/unmatched-events` | GET | Trusted | Live Eventbrite events not linked to a session (and not in a series linked to a group): `eventId`, `name`, `date`, `time`, `length`, `summary`, `seriesId` (set for events with several dates). Used by the Admin page and *Add from Eventbrite* |
| `/api/eventbrite/event-config-check` | GET | Trusted | Check event config (child ticket, consent questions) |

## Backup

| Endpoint | Method | Access | Description |
|---|---|---|---|
| `/api/backup/export-all` | POST | Admin / API key | Export the lists (groups, projects, sessions, entries, profiles, regulars, records, states, templates) plus taxonomy and schema to SharePoint Backups. Excludes Decisions and Logins. |

## Projects

| Endpoint | Method | Access | Description |
|---|---|---|---|
| `/api/projects/documents` | GET | Public | The keys of the projects whose folder under `Projects/` in the Documents library has something in it: `{ keys }` (one Graph call, cached; for the *Projects by location* report's Documents column) |
| `/api/projects/bulk-status` | POST | `bulkEditProjects` | Set the status of several projects: `{ projectIds, status }` (one of the Status choices, or `null` for none) |
| `/api/projects/options` | GET | Public | The Projects list's Status choices, from the SharePoint column: `{ statuses }` |

Projects (`/api/projects`, `/api/projects/:key`) include `status` when set. `POST /api/projects` and `PATCH /api/projects/:key` take `status`: one of the choices, or `''` / `null` for none; anything else is refused (400). They also take `metadata`: the project's one tag as `[{ label, termGuid }]`, or `[]` for none; the Projects list holds a single tag, so more than one is refused (400).

## Email

| Endpoint | Method | Access | Description |
|---|---|---|---|
| `/api/templates[?context=Session]` | GET | `viewTemplates` | Email templates, all or one context's (`Session` or `Profile`), by title: `{ id, title, context, subject, text }` |
| `/api/templates/:id` | GET | `viewTemplates` | One template, with its HTML source (`html`) and `preview: { subject, html, text }` rendered from made-up data for its context |
| `/api/templates` | POST | `editTemplates` | Add a template: `{ title, subject, context }` (context `Session` or `Profile`); returns `{ id }` |
| `/api/templates/:id` | PATCH | `editTemplates` | Change a template's `{ title, subject, context }`, and its `html` and `text` (Handlebars) when given |
| `/api/templates/:id` | DELETE | `editTemplates` | Delete a template |

## Auth

Auth routes are not under `/api/` and are not subject to `requireAuth` or `requireAdmin`.

| Endpoint | Method | Access | Description |
|---|---|---|---|
| `/auth/me` | GET | Public | Current session user |
| `/auth/access` | POST | On the admin list | `{ role: 'admin' \| 'checkin' }`: switch Admin on or off for this sign-in, remembered on the device (Admins work as Check In by default) |
| `/auth/sign-out` | GET | Public | End the sign-in (Logins row, cookies, session); after a Microsoft sign-in, also signs out of Microsoft |
| `/auth/sign-in` | GET | Public | Start a Microsoft (DTV account) sign-in |
| `/auth/signed-in` | GET | Public | Microsoft returns here after sign-in |
| `/auth/signed-out` | GET | Public | Microsoft returns here after sign-out; shows the signed-out banner |
| `/auth/verify/send` | POST | Public | Send verification code email |
| `/auth/verify/check` | POST | Public | Verify code and set session |

---

## Pages

All pages are Vue 3 SPA routes served at `/`.

| Page | URL | Description |
|---|---|---|
| Dashboard | `/` | FY stats, next session, personalised calendar |
| Tools (admin UI) | `/tools` (`/admin` → redirect) | Eventbrite sync buttons, exports, site links |
| Groups | `/groups` | Groups listing with FY filter |
| Group Detail | `/groups/:key` | Stats, regulars, sessions, edit/delete |
| Sessions | `/sessions` | Sessions listing with FY filter, search, group/project/tag filters |
| Session Detail | `/sessions/:group/:date` | Entries, check-in, set hours, gallery, edit/delete |
| Volunteers | `/profiles` | Profiles with FY filter, sort, group filter, search |
| Profile Detail | `/profiles/:slug` | FY stats, group hours, entries, records |
| Entries | `/entries` | Admin-only: all entries with filters and edit modal |
| Login | `/login` | Verification code (self-service) and Microsoft (trusted users) |
| Upload | `/upload` | Volunteer photo upload (authenticated, `?entryId=` param) |
| Consent | `/profiles/:slug/consent` | Privacy and photo consent collection |
