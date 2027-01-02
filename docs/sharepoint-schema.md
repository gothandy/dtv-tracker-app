# SharePoint List Structure Documentation

This document describes the SharePoint list schema for the Tracker site (`/sites/tracker`).

---

## 1. Groups List

**Purpose**: Stores volunteer group information

**Address**: `Lists/Groups` (the tracker finds the list by address; `SHAREPOINT_ADDRESSES` in `backend/config.ts`)

### Columns

| Column Name | Internal Name | Type | Required | Description |
|------------|---------------|------|----------|-------------|
| **ID** | ID | Counter | Auto | Unique identifier (Primary Key) |
| **Title** | Title | Single line of text | No | Shorthand identifier (e.g., "Sat") — used as lookup key |
| **Name** | Name | Single line of text | No | Full display name (e.g., "Saturday Dig") — used in UI |
| **Description** | Description | Single line of text | No | Group description |
| **EventbriteSeriesID** | EventbriteSeriesID | Single line of text | No | Eventbrite Series identifier for the group |
| **Modified** | Modified | Date and Time | Auto | Last modified timestamp (read-only) |
| **Created** | Created | Date and Time | Auto | Creation timestamp (read-only) |

---

## 1a. Projects List

**Purpose**: Stores cross-group volunteer projects (funded work, trails, etc.)

**Address**: `Lists/Projects` (the tracker finds the list by address; `SHAREPOINT_ADDRESSES` in `backend/config.ts`)

### Columns

| Column Name | Internal Name | Type | Required | Description |
|------------|---------------|------|----------|-------------|
| **ID** | ID | Counter | Auto | Unique identifier (Primary Key) |
| **Title** | Title | Single line of text | Yes | Shorthand key (slug, e.g. `bridge`) — used in URLs |
| **Name** | Name | Single line of text | No | Display name |
| **Description** | Description | Multiple lines of text | No | Project description |
| **Metadata** | Metadata | Managed metadata (single value) | No | The project's one tag (same term set as Sessions); SharePoint returns its label as the term's own name, so the tracker looks it up by term ID. Several tags under one trail: #271 |
| **Status** | Status | Choice | No | The project's status. The tracker reads the choices from the column (`GET /api/projects/options`), so adding a choice here adds it to the filter and the Add/Edit modals |
| *(documents)* | — | — | — | Project files in Documents library: `Projects/{Title}/` (top level, beside `Backups/`) |

---

## 2. Sessions List

**Purpose**: Stores volunteer session information with dates and planning notes

**Address**: `Lists/Sessions` (the tracker finds the list by address; `SHAREPOINT_ADDRESSES` in `backend/config.ts`)

### Columns

| Column Name | Internal Name | Type | Required | Description |
|------------|---------------|------|----------|-------------|
| **ID** | ID | Counter | Auto | Unique identifier (Primary Key) |
| **Title** | Title | Single line of text | No | Lookup key (e.g., "2026-02-15 Sat") |
| **Name** | Name | Single line of text | No | Display name for the session |
| **Date** | Date | Date (Date only) | Yes | Session date |
| **Time** | Time | Single line of text | No | Start time HH:MM (24-hour); app defaults to 09:30 when blank |
| **Length** | Length | Number | No | Session duration in hours; app defaults to 3 when blank |
| **Notes** | Notes | Multiple lines of text | No | Planning notes, work done, and actions |
| **Group** | Group | Lookup | No | Links to Groups list (shows Title) |
| **Project** | Project | Lookup | No | Links to Projects list (shows Title) |
| **EventbriteEventID** | EventbriteEventID | Single line of text | No | Eventbrite Event identifier |
| **Limits** | Limits | Single line of text | No | JSON capacity config e.g. `{"new":4,"total":20}` |
| **CoverMedia** | CoverMedia | Number | No | Media library item ID used as session cover photo |
| **Stats** | Stats | Multiple lines of text | No | Pre-computed JSON: `{ "count": N, "hours": N, "media": N, "new": N, "child": N, "regular": N, "cancelledRegular": N, "eventbrite": N }` |
| **Modified** | Modified | Date and Time | Auto | Last modified timestamp (read-only) |
| **Created** | Created | Date and Time | Auto | Creation timestamp (read-only) |

### Lookup Fields
- **Group** / **GroupLookupId**: Lookup to Groups list — associates the session with a volunteer group
- **Project** / **ProjectLookupId**: Lookup to Projects list — optional cross-group project link (Phase 1: set in SharePoint; app reads only)

### Calculated Fields (not stored)
- **Financial Year**: Calculated from Date field (April–March rule)

### Pre-computed Stats (stored in Stats field)
The `Stats` JSON field caches values derived from the Entries list and SharePoint Media Library so that listing and aggregate views don't need to fetch all entries on every request:
- **count**: number of entries (registrations) for this session
- **hours**: sum of entry hours for this session
- **media**: count of uploaded photos/videos in the SharePoint Media Library folder for this session
- **new**: count of entries tagged `#New`
- **child**: count of entries tagged `#Child`
- **regular**: count of active (non-cancelled) entries tagged `#Regular`
- **cancelledRegular**: count of cancelled entries tagged `#Regular` — used to derive effective regular capacity (regularsCount - cancelledRegular)
- **eventbrite**: count of entries created via Eventbrite sync

Stats are written by:
- `POST /api/sessions/refresh-stats` (bulk nightly refresh, also manually triggered from admin page)
- `computeAndSaveSessionStats()` helper (targeted update after each entry write/delete or media upload)

Fall back to zeros if the field is empty (e.g. before first refresh run).

---

## 3. Entries List

**Purpose**: Junction table linking volunteers to sessions — tracks registrations, check-ins, and hours per volunteer per session

**Address**: `Lists/Entries` (the tracker finds the list by address; `SHAREPOINT_ADDRESSES` in `backend/config.ts`)

### Columns

| Column Name | Internal Name | Type | Required | Default | Description |
|------------|---------------|------|----------|---------|-------------|
| **ID** | ID | Counter | Auto | - | Unique identifier (Primary Key) |
| **Title** | Title | Single line of text | No | - | Entry title |
| **Session** | Session | Lookup (indexed) | No | - | Links to Sessions list (shows Title) |
| **Profile** | Profile | Lookup | No | - | Links to Profiles list (shows Title) |
| **Count** | Count | Number | No | 1 | For group registrations |
| **Checked** | Checked | Yes/No | No | No | Check-in status for the volunteer |
| **Hours** | Hours | Number | No | - | Hours worked at this session |
| **Notes** | Notes | Single line of text | No | - | Free-form field; historic #tags (#Regular, #CSR, #Late, #DigLead, #FirstAider, #NoPhoto, #Eventbrite, #New etc.) from pre-Labels entries — app no longer writes to this field |
| **Stats** | Stats | Multiple lines of text | No | - | **Retired** — legacy snapshot JSON; no longer written by the app; will be deleted from SharePoint after the Labels migration is complete |
| **Labels** | Labels | Multi-select choice | No | - | Operational tags set per-entry: `Regular` \| `CSR` \| `Late` \| `FirstAider` \| `DigLead` |
| **BookedBy** | BookedBy | Single line of text | No | - | Order contact email from Eventbrite (whoever made the booking); historic audit trail |
| **EventbriteAttendeeID** | EventbriteAttendeeID | Single line of text | No | - | Eventbrite attendee ID; presence means this entry originated via Eventbrite and is the source of truth for the Eventbrite icon |
| **AccompanyingAdult** | AccompanyingAdult | Lookup (Profiles) | No | - | For child entries: the adult responsible on the day; derived from same Eventbrite order |
| **Modified** | Modified | Date and Time | Auto | - | Last modified timestamp (read-only) |
| **Created** | Created | Date and Time | Auto | - | Creation timestamp (read-only) |

### Entry Labels

`Labels` is a SharePoint multi-select choice field. Valid values: `Regular` | `CSR` | `Late` | `FirstAider` | `DigLead`.

- `Regular` — set automatically by session refresh when a regular volunteer's entry is created/confirmed for a future session
- `CSR`, `Late`, `DigLead`, `FirstAider` — set manually via the entry edit modal on the day
- `FirstAider` specifically means "took on the first aider role on the day"; the qualified/available state comes from `profile.stats.isFirstAider`

The `Stats` field and Notes #tags are retained as read-only historic data. The `Stats` field will be deleted from SharePoint once the Labels migration is confirmed complete.

### Lookup Fields
- **Session** / **SessionLookupId**: Lookup to Sessions list (indexed for performance)
- **Profile** / **ProfileLookupId**: Lookup to Profiles list (indexed for performance)

### Indexes
- **SessionLookupId** — enables `getBySessionIds()` targeted query (session detail page)
- **ProfileLookupId** — enables `getByProfileId()` targeted query (profile detail, targeted stats updates)
- **Created** — enables `getRecent()` targeted query (recent signups homepage widget)
- **Modified** — added alongside Created (auto-added by SharePoint)

### Data Model Notes
This is a **many-to-many junction table** that creates the relationship between:
- One Session can have many Entries (many volunteers)
- One Profile can have many Entries (attend many sessions)

---

## 4. Profiles List

**Purpose**: Stores volunteer profile information including contact details

**Address**: `Lists/Profiles` (the tracker finds the list by address; `SHAREPOINT_ADDRESSES` in `backend/config.ts`)

### Columns

| Column Name | Internal Name | Type | Required | Default | Description |
|------------|---------------|------|----------|---------|-------------|
| **ID** | ID | Counter | Auto | - | Unique identifier (Primary Key) |
| **Title** | Title | Single line of text | No | - | Volunteer name |
| **Email** | Email | Single line of text | No | - | Comma-separated email addresses; first is primary. All used for OAuth login matching and Eventbrite sync |
| **MatchName** | MatchName | Single line of text | No | - | Lowercase name for Eventbrite matching |
| **User** | User | Single line of text | No | - | DTV Entra ID username (e.g. andrew.davies@dtv.org.uk) |
| **IsGroup** | IsGroup | Yes/No | No | No | Flag indicating if this is a group profile |
| **Stats** | Stats | Multiple lines of text | No | - | Pre-computed JSON: `{ "hoursByFY": { "FY2025": N }, "sessionsByFY": { "FY2025": N }, "sessionIds": [N, ...], "isMember": bool, "cardStatus": "Ready", "isFirstAider": bool, "noPhoto": bool }` |
| **Modified** | Modified | Date and Time | Auto | - | Last modified timestamp (read-only) |
| **Created** | Created | Date and Time | Auto | - | Creation timestamp (read-only) |

### Pre-computed Stats (stored in Stats field)
The `Stats` JSON field caches values derived from the Entries and Records lists so that listing and aggregate views don't need to fetch all entries on every request:
- **hoursByFY**: dictionary of hours per financial year (e.g. `{ "FY2025": 120.0, "FY2026": 45.5 }`)
- **sessionsByFY**: dictionary of session count per financial year
- **sessionIds**: ordered list of session IDs the volunteer has attended; `sessionIds[0]` is their first-ever session (used to derive `isNew`)
- **isMember** reports membership today from [approved periods](features/records.md#charity-membership). Apply records an application only.
- **cardStatus**: latest Discount Card State or null. Use individual Records for overlapping benefits on the Profile
- **isFirstAider**: true if the profile holds a valid (non-expired) First Aid Certificate record
- **noPhoto** is true when the current Photo Consent answer is missing or declined.

`thisFY` and `lastFY` totals are derived at request time from the dictionaries using `calculateCurrentFY()`. This avoids stale data at financial year boundaries.

Stats are written by:
- `POST /api/profiles/refresh-stats` (bulk nightly refresh, also manually triggered from admin page)
- `computeAndSaveProfileStats()` helper (targeted update after each entry write/delete or record write)

Fall back to zeros/false if the field is empty (e.g. before first refresh run).

### Integration Points
- **Eventbrite**: Uses MatchName field (lowercase name) to sync with external Eventbrite registrations

---

## 5. Regulars List

**Purpose**: Tracks which volunteers are regular members of specific groups

**Address**: `Lists/Regulars` (the tracker finds the list by address; `SHAREPOINT_ADDRESSES` in `backend/config.ts`)

### Columns

| Column Name | Internal Name | Type | Required | Description |
|------------|---------------|------|----------|-------------|
| **ID** | ID | Counter | Auto | Unique identifier (Primary Key) |
| **Title** | Title | Single line of text | No | Regular membership title |
| **Profile** | Profile | Lookup | No | Links to Profiles list (shows Title) |
| **Group** | Group | Lookup | No | Links to Groups list (shows Title) |
| **AccompanyingAdult** | AccompanyingAdult | Lookup | No | For child regulars: the adult responsible on the day; copied to entry when regulars are added to a session |
| **Modified** | Modified | Date and Time | Auto | Last modified timestamp (read-only) |
| **Created** | Created | Date and Time | Auto | Creation timestamp (read-only) |

### Lookup Fields
- **Profile** / **ProfileLookupId**: Lookup to Profiles list
- **Group** / **GroupLookupId**: Lookup to Groups list
- **AccompanyingAdult** / **AccompanyingAdultLookupId**: Lookup to Profiles list

### Data Model Notes
This is a **many-to-many junction table** that creates the relationship between:
- One Profile can be a Regular of many Groups
- One Group can have many Regular volunteers

---

## 7. Logins List

**Purpose**: One row per sign-in, for volunteers (email code) and staff (Microsoft), so sign-ins survive restarts and deploys. Each row matches a `dtv-auth` cookie. Rows expire after `LOGIN_HOURS` (72h, `backend/config.ts`) and are deleted by the nightly job. Sign-out deletes the row. Emergency revocation: delete all items (everyone signs in again); one person: delete their rows.

**Permissions**: restricted to site **Owners** (inheritance stopped). Anyone who could add rows could forge a sign-in. The tracker isn't affected: its access is the site grant.

**Address**: `Lists/Logins` (the tracker finds the list by address; `SHAREPOINT_ADDRESSES` in `backend/config.ts`)

### Columns

| Column Name | Internal Name | Type | Required | Description |
|-------------|---------------|------|----------|-------------|
| Title | Title | Single line of text | Yes | SHA-256 hex hash of the raw 128-bit token; built-in, indexed by default |
| Profile | Profile | Lookup (→ Profiles) | Yes | Profile at sign-in, for people reading the list; not used for access |
| Email | Email | Single line of text | No | The address the person proved: the `@dtv.org.uk` account Microsoft confirmed, or the address the code was sent to. **Access is worked out from this**, with the same check as sign-in; rows without it are ignored (sign in again) |
| Method | Method | Choice: `Email Code`, `Microsoft` | No | How the person signed in. Microsoft: the Email must be a profile's `User`, role from `TRACKER_ADMIN_USERS`. Email Code: profiles whose `Email` includes it |
| Agent | Agent | Single line of text | No | Browser user agent at sign-in |
| Created | Created | Date (auto) | — | Sign-in time; used for the 72h expiry query (`Created ge '<since>'`); auto-managed by SharePoint |

### Notes
- `Title` stores only the SHA-256 hash — the raw token is never persisted
- Multiple rows per profile are normal (multiple devices / multiple logins)
- `validateAuthToken` queries: `fields/Title eq '<hash>' and fields/Created ge '<now-minus-TTL>'`
- Expired rows are deleted by the nightly job (`deleteExpiredLogins`); never backed up, never copied to a test site

---

## 6. Records List

Each row in `Lists/Records` represents one item belonging to a Profile. See [Records, States and Decisions](features/records.md) for the agreed lifecycle, field meanings and which items to use for a particular view.

| Internal name | SharePoint type | Meaning |
| --- | --- | --- |
| ID | Counter | Stable item identity, including through a change of State |
| Title | Single line of text | Built-in SharePoint label |
| Profile | Lookup to Profiles | Volunteer who owns this item. Graph field `ProfileLookupId` |
| State | Lookup to States | Current State and its Type. Graph field `StateLookupId` |
| Date | Date and Time | Timestamp of the decision establishing or reconfirming the saved State. Compare instants and display the UK calendar day |
| Start | Date only | First applicable day where known, including effective admission for membership. Unused for Privacy and Photo Consent |
| End | Date only | Last applicable day for expiry-based items. Effective cessation date for membership. Unused for Privacy and Photo Consent |
| Subtype | Single line of text | Classification such as certificate name or DofE level. Terms version for Privacy and Photo Consent |
| Notes | Multiple lines of text | Plain text, append changes off. Up to 255 characters in the form. The current Privacy and Photo forms label this Email. See [submission evidence](features/records.md#terms-and-email) |
| Created, Modified | System timestamps | When SharePoint created and last changed the row |

A Profile may have several items of one Type. State, Date, Start and End describe different facts. The Type comes from the State lookup. Date remains part of the model even for an item with both period dates.

## 6b. States List

Tracker resolves `Lists/States` at startup. Maintain one definition per **RecordType and Name** pair. A State can be used by many Records.

| Internal name | SharePoint type | Meaning |
| --- | --- | --- |
| Title | Single line of text | Readable lookup label, for example Charity Membership Admit |
| RecordType | Choice | Type shared with the Record Type definitions |
| Name | Single line of text | Saved State name offered in the selector, for example Accept |
| Config | Multiple lines of text | Plain JSON text with append changes off. Contains display variants and an optional entry icon rule |

The [reference definitions](features/records/states.json) show Config as an object. Store that object as JSON text in the SharePoint field. Use the target site's lookup IDs. A display change at expiry does not create another State or modify the Record.

---

## 6c. Decisions List

**Audit only.** Tracker appends an entry to `Lists/Decisions` for each initial decision, reconfirmation, State change or correction to State or Date. An edit confined to Start, End, Subtype or Notes adds no Decision. Staff investigate directly in SharePoint. Tracker derives the item's facts from [Records and States](features/records.md#decisions-and-audit) alone. Only Eventbrite checks for an existing audit entry. This check never controls a Record update.

| Field | SharePoint type | Meaning |
| --- | --- | --- |
| Title | Built-in single line of text | Indexed with unique values enforced. Tracker assigns a fresh reference per write and reuses it for targeted retries. Eventbrite checks the [audit fields](features/records.md#eventbrite-submissions) when importing again. Optional for direct entry |
| Record | Single lookup to Records → ID | Required. The item to which this decision applies |
| State | Single lookup to States → Title | Required. State at the time of this decision, which may differ from the current Record |
| Date | Date and Time | Required. Original decision timestamp, including for late Eventbrite evidence |
| Source | Single line of text | `Tracker` for changes made in Tracker, including corrections. `Eventbrite` for Eventbrite answers. Direct SharePoint entries can leave this blank |

The linked consent Record identifies the terms version. This schema does not preserve the address of each response. SharePoint supplies Created and Created By automatically. Neither identifies the submission source. Check Record, State, Date and Source together for Eventbrite duplicates.

### Checking and recovering an audit write

From the configured Tracker installation, run `node dist/backend/services/retry-decision.js --check` to verify the column definitions and lookup targets without reading audit entries. Tracker discovers list addresses at startup. Restart it if the list was created after startup.

If the audit write fails or times out, Tracker keeps the saved Record. Look for `[Decisions] Retry:` in the server log. Copy the JSON after that label unchanged, including the site and Title. In the same environment run `node dist/backend/services/retry-decision.js '<JSON>'` with that object as one argument. This submits only the original audit entry. Do not resubmit a Tracker form. Eventbrite can also fill an audit gap on replay once the duplicate check is implemented.

If SharePoint reports a duplicate Title, check the matching entry directly in SharePoint. A lost response can leave a successful write unconfirmed. Keep the original reference to prevent duplicates.

---

## 8. Templates List

**Purpose**: Email templates, shown in the tracker as *Email templates*. Admins add, edit and delete them in the tracker, the HTML and Text on the template's page (*Source*, with *Help* listing the variables and Handlebars). Changes made directly in SharePoint show in the tracker within 5 minutes (or straight away after *Clear all server caches* on the Tools page). Each row is Handlebars, wrapped in `templates/email/base.hbs` with the `{{#section}}` and `{{{nl2br}}}` helpers (`backend/services/email-renderer.ts`).

**Address**: `Lists/Templates` (the tracker finds the list by address; `SHAREPOINT_ADDRESSES` in `backend/config.ts`)

### Columns

| Column Name | Internal Name | Type | Required | Description |
|-------------|---------------|------|----------|-------------|
| Title | Title | Single line of text | Yes | The name shown in *Send Email*, e.g. *Pre-Dig* |
| Context | Context | Choice: `Session`, `Profile` | Yes | What the email is about, which decides its variables, recipients and where it's offered. Defined once in `types/email-template.ts` |
| Subject | Subject | Single line of text | Yes | Handlebars, not HTML-escaped |
| HTML | HTML | Multiple lines of text (plain text) | No | Handlebars body; must be plain text, as rich text would rewrite it |
| Text | Text | Multiple lines of text (plain text) | No | Handlebars plain-text version |

### Contexts and their variables

- **Session**: sent from a session's *Send Email* to its entries, one personalised email each.
- **Profile**: sent from the Profiles page's *Send Email* to the ticked profiles.

Each context's variables are listed, with descriptions, in `TEMPLATE_VARIABLES` (`types/email-template.ts`), and shown on a template's page under *Help*; they're filled in by `buildSessionTemplateVars` / `buildProfileTemplateVars` in `backend/services/email-vars.ts` (a test keeps the two in step).

---

## Data Model Overview

### Entity Relationship Diagram

```
┌─────────────┐
│   Groups    │
└──────┬──────┘
       │
       │ 1:N
       │
┌──────▼──────────┐           ┌──────────────┐
│    Sessions     │           │   Regulars   │
└──────┬──────────┘           └──┬───────┬───┘
       │                         │       │
       │ 1:N                     │       │
       │                         │       │
┌──────▼──────────┐              │       │
│     Entries     │              │       │
└──────┬──────────┘              │       │
       │                         │       │
       │ N:1                N:1  │       │ N:1
       │                         │       │
       └──────────────┬──────────┘       │
                      │                  │
               ┌──────▼──────┐           │
               │   Profiles  │───────────┘
               └──────┬──────┘
                      │ 1:N
               ┌──────▼──────┐
               │   Records   │
               └─────────────┘
```

### Key Relationships

1. **Groups → Sessions**: One group can have many sessions
2. **Sessions → Entries**: One session can have many entries
3. **Profiles → Entries**: One volunteer can have many entries
4. **Profiles → Regulars**: One volunteer can be regular for many groups
5. **Groups → Regulars**: One group can have many regular volunteers
6. **Profiles → Records** — one volunteer can have many items.
7. **States → Records** — one State definition can describe many items.
8. **Records → Decisions** — one item can have many decisions, each with its own State lookup.

---

## Notes

### Lookup Field Conventions
- Graph API returns both display values and lookup IDs (e.g., `Group` and `GroupLookupId`). Use lookup IDs for joins and filtering.
- Field name constants are defined in `services/field-names.ts` — use these instead of hardcoded strings.

### Calculated Fields
- The app calculates all derived values (hours, registrations, financial year, membership) from their source data. Use membership Records for dated membership enquiries.
- No Power Automate flows update fields. The app is the sole source of truth for derived data.
- Server-side caching (5-minute TTL) keeps this performant despite recalculating on each request.

### Pagination
- Microsoft Graph API returns a maximum of 999 items per request. Always follow `@odata.nextLink` to retrieve all items from large lists.

### Single Line of Text Fields
- 255 character max length.

---

*Last Updated: 2026-03-29*
