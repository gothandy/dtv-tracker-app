# Backend Features

## Core CRUD

Full create/read/update/delete for all entities via TypeScript API routes:

- **Groups** — volunteer crews; key used as URL slug and folder prefix
- **Sessions** — events linked to a group; date required; hours and registrations calculated from entries
- **Entries** — volunteer↔session junction; check-in (`Checked`), `Hours`, `Count`, `Notes` (hashtags)
- **Profiles** — volunteer records; `Email` comma-separated for multi-address matching
- **[Records](records.md)** hold individual items and their latest decision for each Profile.
- **States** supply each Record's Type, saved State name and display rules.
- **Decisions** preserve the audit for staff in SharePoint. Runtime views and imports use Records and States alone.
- **Regulars** — profile↔group regular assignments

## Volunteer Tracking

- **Registration**: create an Entry linking a volunteer to a future session
- **Check-in**: mark Entry as `Checked`; triggers stats recalculation
- **Hours**: set per entry or bulk-set across a session
- **Bulk add regulars**: add all regulars for a group to a session in one action
- **Profile transfer**: merge duplicate profiles — moves all entries to the target profile

## Eventbrite Integration

Sync routes in [routes/eventbrite.ts](../../backend/routes/eventbrite.ts):

- **Session sync**: matches Eventbrite events to groups by `EventbriteSeriesID`; creates missing sessions
- **Attendee sync** matches Profiles and creates Entries. Profile stats flag possible duplicates.
- **[Consent sync](eventbrite.md#nightly-sync)** fetches bookings independently and applies answers across sessions in booking order.
- **Nightly update** (`POST /api/eventbrite/nightly-update`): full run — session sync → attendee sync → consent sync → stats refresh → backup export → cache warmup; returns human-readable summary for email notification
- **Azure Logic App** triggers nightly update daily at 05:30 UTC via `X-Api-Key` auth

## Session Taxonomy

Terms stored as managed metadata on the Sessions list via SharePoint Term Store (Graph beta). Term set: `tagsTermSetId` in `backend/config.ts`. Hierarchical — hours aggregate up to ancestor terms. Bulk application supported via `POST /api/sessions/bulk-tag`. See [docs/features/tagging.md](tagging.md) for write mechanism detail (hidden companion field workaround).

## Media

Upload, storage, and serving — see [docs/features/media.md](media.md).

## Server-Side Caching

Four independent caches (NodeCache, column schema, taxonomy tree, cover image). Targeted invalidation on writes — only the affected keys are evicted. Session listing performance relies on pre-computed `Stats` JSON field on Sessions list, refreshed after every entry write and via nightly bulk refresh. See [AGENTS.md](../../AGENTS.md#caching-architecture) for TTL table.

## Session Email Notifications

Email templates are rows of the SharePoint *Templates* list (Title, Context, Subject, HTML, Text; [sharepoint-schema.md](../sharepoint-schema.md)), in Handlebars. `renderEmail(template, vars)` wraps the HTML in `templates/email/base.hbs`, with MSO-safe table structure via the `{{#section}}` block helper. A template's Context (`types/email-template.ts`) decides its variables and where it's offered: Session templates from a session's *Send Email* (`POST /api/entries/:id/notify`), Profile templates from the Profiles page (`POST /api/profiles/bulk-email`). Sent via Microsoft Graph Mail from the `TRACKER_SHARED_MAILBOX` setting. Outside production, only to the email safe list (`email-safe-list.ts`; see [configuration.md](../configuration.md#email-outside-production)). Preview with made-up data: `GET /api/templates/:id` (`sampleTemplateVars`).

## Nightly Backup Export

`POST /api/backup/export-all` exports the [listed data sets](../api.md), taxonomy and schema to `Backups/` in the Shared Documents library as JSON. SHA-256 diff check skips unchanged files. The nightly update also runs this export. It includes Records and States but omits Decisions and Logins. Recovering the JSON files alone cannot restore the decision history.

Project documents live in `Projects/{slug}/` on the Documents library drive (`sharePoint.libraries.documents`, same as `Backups/`). Subfolders are supported. `GET /api/projects/:key/attachments` returns a `DocsTreeNode[]` tree (folders + files with slug URLs). Files are served to the public at `GET /projects/:key/docs/{slug-path}` (recursive mirror of `Projects/{key}/`; no SharePoint login; 6h server / 24h browser cache). Governance PDFs use `/docs/*.pdf` only. Renaming a project key (`PATCH`) moves the drive folder to `Projects/{newKey}/` before updating the list item (409 if the destination folder already exists).

## Stats Pipeline

Pre-computed `Stats` field on Sessions list stores aggregate JSON (count, hours, new, child, regular, eventbrite, media). Kept fresh by `computeAndSaveSessionStats()` after every entry/record/media write. Profiles list has a similar `Stats` field used by the dashboard. Detail pages always fetch live entry data — Stats used only by listing and aggregate views.

## Auth / Graph client credentials

Expired or invalid `TRACKER_ENTRA_CLIENT_SECRET` (AADSTS7000222 / 7000215) is mapped to a short UI message: **Entra ID secret needs updating, see readme.** See [readme.md](../../readme.md) troubleshooting and [sharepoint-setup.md](../sharepoint-setup.md).

## Planned

- Sync logging to a SharePoint Logs list
- Report generation with custom date ranges and export
