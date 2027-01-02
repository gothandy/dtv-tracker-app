# Eventbrite Integration

## Design Principles

**Add, never delete.** The sync creates missing items and updates existing ones. Cancellations set a `Cancelled` date on an Entry; the Entry itself is kept.

**Targeted patches only.** For existing Entries, set `EventbriteAttendeeID` only when missing and `Cancelled` only when blank. Tracker handles supplied answers under the [consent rules](records.md#consent). A repeated import is not a new submission.

**Err on the side of a duplicate profile.** When matching an Eventbrite attendee to a Profile, the sync requires name plus compatible email to be confident. If the name matches but emails differ, a new Profile is created rather than risk exposing one person's data to another. Duplicate profiles surface as a warning badge via the profile stats system.

## ID Storage

Eventbrite IDs are stored at the same level as the DTV object they identify.

| DTV Entity | SharePoint Field | Eventbrite Object |
|------------|------------------|-------------------|
| Group | `EventbriteSeriesID` | Recurring series |
| Session | `EventbriteEventID` | Specific event instance |
| Entry | `EventbriteAttendeeID` | Attendee / ticket holder |

We do not store `EventbriteOrderID` on Entries. Orders belong to Eventbrite's booking/payment layer, while DTV Entries represent one Profile booked onto one Session.

## Volunteer Matching

Attendees are matched to existing Entries and Profiles via a priority chain:

1. **`EventbriteAttendeeID` match** (deterministic) — if an Entry already carries the attendee ID, reuse its Profile link.
2. **Profile ID match** — if no AttendeeID match but the Profile is already booked on this session, `EventbriteAttendeeID` is stamped onto the existing Entry (only if not already set).
3. **Name + email match** — `Profile.MatchName` / `Profile.Title` normalised to lowercase, combined with attendee email. High confidence — a new Entry is created with `EventbriteAttendeeID`. Attendee names are decoded first (`b'PAUL' b'HARTWELL'` → `PAUL HARTWELL`) when fetched from Eventbrite.
4. **Name-only match** — used when emails are compatible (absent on one or both sides). A new Entry is created.
5. **No match, or name match with conflicting emails** — a new Profile and Entry are created. A conflict may indicate a different person. Flag the possible duplicate for review.

`Entry.EventbriteAttendeeID` is the source of truth for the Eventbrite icon on entry cards. The legacy `#Eventbrite` Notes tag and `stats.manual.eventbrite` field remain on pre-migration entries but are no longer used or written by the sync.

## Nightly Sync

Triggered by Azure Logic App via:

`POST /api/eventbrite/nightly-update`

The nightly update runs these steps before refreshing stats, exporting the backup and warming the cache.

1. **sync-sessions** — finds Eventbrite events by `EventbriteSeriesID` and creates missing Sessions.
2. **sync-attendees** — fetch attendees for today's and future linked sessions. For each booking resolve the Profile, ensure the Entry exists and process both consent answers. A matched Entry saves repeating the Entry write. Always check its answers under the [Eventbrite replay rules](records.md#eventbrite-submissions). Stamp a cancellation once using sync time when the original cancellation time is unavailable. Cancellation alone says nothing about consent.

One booking is the unit of work. SharePoint writes can fail independently. On retry, reuse existing links and fill missing work. Keep a successful Privacy answer if Photo fails. A missing audit entry must never cause a newer withdrawal to be overwritten.

Eventbrite HTTP calls retry twice on 429, 502, and 503 (1s then 2s). A gateway HTML page is not passed through as the UI error.

Tools offers Refresh Events and Fetch New Attendees. Run All performs them in that order. Consent travels with each attendee booking.

## Per-Session Refresh

`POST /api/sessions/:group/:date/refresh`

Manual trigger from the session detail page. Syncs regulars and Eventbrite attendees for a single session using the same `syncAttendeesForSession()` function. Checks configuration and processes consent using the same booking rules as the nightly run.

## Historic Backfill

A one-time backfill was run to populate `EventbriteAttendeeID` on existing Entries that predate the field. It matched by profile name against Eventbrite attendees for each session, updating 680 entries across 227 sessions. The endpoint has been removed.

## Duplicate Detection

Duplicate detection is handled entirely by the profile stats warnings system (`profile-stats.ts`). Profiles sharing the same `Title` or `MatchName` key gain a `"Possible Duplicate"` warning in `Profile.Stats.warnings`. This warning surfaces as a badge on entry cards. The sync no longer tags entries with `#Duplicate` or `stats.manual.duplicate`.
