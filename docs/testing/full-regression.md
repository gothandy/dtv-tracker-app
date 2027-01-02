# DTV Tracker — Manual Test Script

Run on the preview (https://preview.tracker.dtv.org.uk) or locally with `npm run dev` at http://localhost:3000. Log in via Microsoft Entra ID. Both use the preview site, a copy of live data.

**Priority key:**
- **HIGH** — Writes to SharePoint (creates, updates, deletes data)
- **MEDIUM** — Reads from APIs (SharePoint, Eventbrite)
- **LOW** — UI-only (client-side filtering, styling, navigation)

---

## HIGH PRIORITY — Write Operations

### H1. Authentication & Permissions
- [ ] Admin (on `TRACKER_ADMIN_USERS`) signs in with Microsoft → works as **Tracker Assist** (Check In): no Tools, no Admin-only buttons; Admin-only APIs refuse (403)
- [ ] Own profile page → action bar *To Admin* (up arrow; tooltip *Switch to Tracker Admin*; *To Assist* has a down arrow) → Admin straight away; remembered after signing out and in again on the same device; *To Assist* turns it off
- [ ] The switch shows only on your own profile, and only for people on the admin list; `POST /auth/access` from anyone else → 403

- [ ] Unauthenticated visit to `/` (homepage) loads without redirect — stats, sessions, groups nav cards visible; volunteers nav card hidden; admin button hidden; header shows "Log in" button
- [ ] Unauthenticated visit to `/sessions` loads without redirect
- [ ] Unauthenticated visit to `/groups` loads without redirect; regulars count shows 0
- [ ] Unauthenticated visit to `/docs` loads without redirect; burger menu shows **Docs** link
- [ ] `/docs` lists top-level governance folders from SharePoint `Docs/` only (no nested content); PDF lozenge opens via tracker URL (`/docs/.../file.pdf`), not SharePoint
- [ ] `/docs/health-and-safety` opens the Health and Safety section with nested folders expanded on one page; URL is shareable
- [ ] `/docs/charity/annual-reports/2025-26` opens the Charity section and scrolls to the nested folder
- [ ] `https://docs.dtv.org.uk/` returns 301 to `https://tracker.dtv.org.uk/docs`
- [ ] Legacy privacy notice URL `https://docs.dtv.org.uk/it-and-data/data-protection/2025-08-01-dtv-privacy-notice.pdf` returns 301 to `https://tracker.dtv.org.uk/docs/data-protection/dtv-privacy-notice.pdf` (not `/docs/it-and-data/...`)
- [ ] Unauthenticated visit to `/groups/:key` loads without redirect; regulars section hidden
- [ ] Unauthenticated visit to `/sessions/:group/:date` loads; entries section and free parking card hidden
- [ ] Unauthenticated visit to `/profiles` redirects to `/login` (trusted route)
- [ ] Unauthenticated visit to `/profiles/:slug` redirects to `/login`
- [ ] Unauthenticated `GET /api/entries/recent` returns 401
- [ ] Unauthenticated visit to `/` does not trigger a `GET /api/entries/recent` request (check Network tab — recent sign-ups section should not be fetched)
- [ ] Unauthenticated API 401 from the SPA fetch layer redirects to `/login?returnTo=...` (not `/auth/sign-in`)
- [ ] `/login` shows self-service (verification code) and Microsoft cards; email card only when mail sending is configured
- [ ] Enter email, click "Send verification code" → both cards hide, sent-confirmation section appears with 15:00 countdown
- [ ] Countdown ticks down to 00:00 then stops
- [ ] Click "Didn't receive the email? Back to log-in" → cards restored, countdown stopped, form re-enabled
- [ ] Enter verification code from email → signed in, redirected to destination (or / if no returnTo)
- [ ] Open email prefill link (/login?email=...&code=...) → code entry shown; verify → signed in
- [ ] Wrong code 5 times → must request a new code
- [ ] Expired code → expired card shown; resend works
- [ ] Email not in Profiles → inline error on verify (not a redirect)
- [ ] **Microsoft without Profile `User`:** Entra completes but no volunteer row has `User` = signed-in email → session cleared → `/login?reason=dtv-not-authorised` with explanation (not browsing as Public with a session)
- [ ] After `dtv-not-authorised`, user can still use self-service login or fix `User` in SharePoint and retry Microsoft
- [ ] Successful Microsoft login redirects back to `/` (or originally requested page via `returnTo`)
- [ ] **trackerAccess (spot check):** as Check In or Admin, open volunteers list or profile detail for someone with Profile `User` set — response includes `trackerAccess` `checkin` or `admin`; entry list on session detail passes through per-row `trackerAccess` where applicable (badge icons for dig leads)
- [ ] Click Logout — session cleared, redirected to Microsoft logout
- [ ] API key auth: `POST /api/eventbrite/nightly-update` with valid `X-Api-Key` succeeds without session
- [ ] Invalid/missing API key returns 401
- [ ] API key only works for `/api/eventbrite/` paths — rejected on other endpoints
- [ ] **Admin user** (in `TRACKER_ADMIN_USERS`): all edit/create/delete buttons visible, all API calls succeed
- [ ] **Check In user** (profile has matching `User` field): admin buttons hidden, check-in controls visible
- [ ] Check In: check-in checkbox on session detail works (PATCH `/api/entries/:id`)
- [ ] Check In: Set Hours button on session detail works (today/future sessions; disabled on past sessions)
- [ ] Check In: session edit modal shows only Display Name and Description (Group, Date, Eventbrite ID, Delete hidden)
- [ ] Check In: saving session edit with title/description works (PATCH succeeds)
- [ ] Check In: regulars checkbox on profile detail works (add/remove)
- [ ] Check In: Refresh button visible on session detail; enabled for today/future sessions only (disabled on past sessions)
- [ ] Check In / Admin: on today and future sessions, parking notice appears under title/description/tags with mailto link to `fodtrails@forestryengland.uk`; hidden for public/self-service and past sessions
- [ ] Check In: Add Entry link visible on session detail, can add entry for existing volunteer
- [ ] Check In: can create new profile from add-entry page ("+ Add New" button)
- [ ] Check In: edit profile button visible, can update name/email
- [ ] Check In: Upload button on entry detail visible and functional (navigates to `/upload?entryId=:id`)
- [ ] Check In: Add Record, Transfer, Delete still hidden on profile page
- [ ] Check In: `POST /api/profiles/:slug/records`, `PATCH`/`DELETE /api/records/:id`, `POST /api/records/bulk` and `GET /api/records/export` return 403
- [ ] Check In: `POST /api/groups` returns 403
- [ ] Check In Only: `DELETE /api/sessions/:group/:date` returns 403
- [ ] Check In Only: `GET /api/sessions/export` returns 403 (GDPR)
- [ ] Check In Only: admin page shows only Icon Legend section
- [ ] `/auth/me` returns `role: "admin"` or `role: "checkin"` based on env var
- [ ] **Self-Service user** (profile has matching `Email`, verification code): no admin/check-in/edit controls visible
- [ ] Self-Service: sessions page loads; CSV download button and session checkboxes **not shown** (trusted-only)
- [ ] Self-Service: Advanced section on sessions page still functional (tag, group, and project filters work)
- [ ] Self-Service: groups page shows zero regulars count; group detail page shows **no regulars list**
- [ ] Self-Service: group detail shows "You are a regular volunteer for this group" message if applicable
- [ ] Self-Service: visiting own profile detail page loads and shows own data
- [ ] Self-Service: visiting another volunteer's profile — API returns 403; page shows "You don't have permission to view this profile" with back link (not a blank error)
- [ ] Self-Service: volunteers listing page is blocked — API returns 403 (not 200 with empty list)
- [ ] Self-Service: `GET /api/profiles` (volunteers list endpoint) returns 403
- [ ] Self-Service: `GET /api/sessions/export` returns 403
- [ ] Self-Service: `GET /api/records/export` returns 403
- [ ] Self-Service: `GET /api/tags/hours-by-taxonomy?profile=some-name` returns 401 (auth required for profile param)
- [ ] Self-Service: `GET /api/tags/hours-by-taxonomy` (no profile param) returns 200 — tag stats are public
- [ ] Self-Service: own profile response does **not** include `duplicates` or `linkedProfiles` fields
- [ ] Self-Service: can register for a future session (POST to `/api/sessions/:group/:date/entries` with own profileId)
- [ ] Self-Service: registering for a session that already has their entry returns 409 (duplicate prevention)
- [ ] Self-Service: cannot register another volunteer — `POST /api/sessions/.../entries` with a different profileId returns 403
- [ ] Self-Service: can cancel own future booking via `PATCH /api/entries/:id` with `{ cancelled: true }`; another volunteer’s entry returns 403; `DELETE /api/entries/:id` returns 403 (admins only)
- [ ] Self-Service: session detail stats match stored `session.stats` values (same regular/new/child/eventbrite totals as trusted view); regulars denominator uses cancellation-adjusted value (`regularsCount - cancelledRegular`)
- [ ] Self-Service: Upload button visible on own entry detail; can upload photos
- [ ] **Public API security — media PII**: `GET /api/media?sessionId=X` response does **not** contain `name` or `webUrl` fields (these embed uploader's name in the filename)
- [ ] **Public API security — media PII**: authenticated `GET /api/media?sessionId=X` response **does** include `name` and `webUrl`
### H2. Create group
- [ ] Groups page → "+" button → modal with Key (required), Display Name, Description
- [ ] Missing key shows validation error
- [ ] `POST /api/groups` — `{ key, name?, description? }`
- [ ] Redirects to new group detail page

### H3. Edit group
- [ ] Group detail → pencil icon → modal with Display Name, Description, Eventbrite Series ID
- [ ] `PATCH /api/groups/:key` — `{ displayName?, description?, eventbriteSeriesId?, key? }`
- [ ] Renaming key to an existing group key returns 409 (no duplicate Title values)
- [ ] Page reloads with updated values

### H4. Delete group
- [ ] Group detail → edit modal → Delete button → confirmation dialog
- [ ] `DELETE /api/groups/:key`
- [ ] Redirects to groups listing

### H5. Create session
- [ ] Group detail or sessions page → "New Session" button → modal with the same fields and order as Edit Session: Display Name, Description, Date, Start time, Length, Group (sessions page only), Project, Eventbrite Event ID
- [ ] Group detail: Admin and Check In see "Add session" and the Eventbrite button; only Admin sees Edit. Sessions page "Add session" is Admin only
- [ ] A group with an Eventbrite Series ID: the Eventbrite button opens the series on Eventbrite instead (its sessions come from the nightly sync); the actions bar wraps rather than overflowing
- [ ] Start time and Length prefill defaults (`09:30`, `3`); blank on submit still stores those defaults
- [ ] Invalid Length (0, negative) shows an error and does not create the session
- [ ] `POST /api/sessions` — `{ groupId, date, time?, length?, name?, description?, projectId?, eventbriteEventId? }`; Check In allowed
- [ ] Redirects to session detail / appears in list
- [ ] A session already on that date for the group: the modal shows "A session for this group already exists on …"

### H5a. Add from Eventbrite
- [ ] Group detail (not linked to a series) → Eventbrite button → *Add from Eventbrite* modal with a dropdown of upcoming one-off Eventbrite events not yet in the tracker, soonest first; events with several dates are not listed
- [ ] Pick one → Next → Add Session opens pre-filled: Date, Start time, Length, Display Name, Description (Eventbrite's summary) and Eventbrite Event ID from the event; all editable; the description shows on the new session
- [ ] Create → session detail; its Eventbrite link opens the event; Refresh brings in attendees
- [ ] Open the Eventbrite button again: that event is no longer listed
- [ ] No events to add → "No upcoming Eventbrite events to add." and **Add manually**, which opens a blank Add Session; Eventbrite unreachable → the modal's error line "Could not load events from Eventbrite"

### H6. Edit session
- [ ] Session detail → pencil icon → modal with Display Name, Description; admin also sees Date, Start time, Length, Group, Project, Limits, Eventbrite Event ID
- [ ] Start time / Length prefill from session (blank SharePoint → `09:30` / `3`); blank on save → same defaults
- [ ] Invalid Length (0, negative) shows an error and does not save / overwrite the session
- [ ] Session detail Time row always shows a range (defaults when SharePoint Time/Length blank)
- [ ] Group dropdown pre-selects current group
- [ ] `PATCH /api/sessions/:group/:date` — `{ displayName?, description?, eventbriteEventId?, date?, time?, length?, groupId?, projectId?, limits? }`
- [ ] Changing date redirects to new URL
- [ ] Changing date on a session whose Title matches the auto-generated format (`YYYY-MM-DD GroupKey`) — Title is automatically updated to the new date; verify in SharePoint
- [ ] Changing group shows confirmation: "Move this session to [group]? All existing entries will remain attached."
- [ ] Changing group redirects to new group/date URL
- [ ] Changing both group and date redirects correctly

### H7. Delete session
- [ ] Session detail → edit modal → Delete button → confirmation
- [ ] `DELETE /api/sessions/:group/:date`
- [ ] Redirects to sessions listing

### H8. Create entry (register volunteer)
- [ ] Add entry page → search volunteer → select → add notes/tags → "Create Entry"
- [ ] `POST /api/sessions/:group/:date/entries` — `{ profileId, notes? }`
- [ ] Redirects to session detail

### H9. Check-in toggle
- [ ] Session detail → toggle entry checkbox
- [ ] `PATCH /api/entries/:id` — `{ checkedIn: true/false }`
- [ ] Visual checkmark updates immediately

### H9a. Entry card icons
- [ ] Check the [four Record indicators](../features/records.md#session-and-entry-indicators) in Session, Entry, recent and Profile history views. Show No Photo and No Consent independently and together, including on past sessions without a future booking. Check that staff can distinguish refusal from missing consent.
- [ ] Verify certificate and DofE coverage before, on and after both boundaries. A DofE request has no badge. Complete and Submit preserve it for sessions within the window.
- [ ] Verify a current benefit and pending renewal are both accessible on the Profile. Check Ready to collect and submitted permit registrations. No benefit icons appear on Entries.
- [ ] Volunteer with an accompanying adult set on their entry → Child icon shown in session entry list
- [ ] Volunteer with no accompanying adult → no Child icon
- [ ] Volunteer whose profile has any computed warnings (e.g. Possible Duplicate, No Consent) → Profile Warning badge shown in session entry list
- [ ] Volunteer with no profile warnings → no Profile Warning badge
- [ ] Profile Warning badge does **not** appear on entries when viewing a profile's session history (filtered out as a badge type)

### H10. Edit entry (live save)
- [ ] Entry detail → change Checked In, Count, Hours, Notes
- [ ] `PATCH /api/entries/:id` — `{ checkedIn?, count?, hours?, notes?, labels? }`
- [ ] Green flash on success, red on error
- [ ] Notes debounced 500ms
- [ ] Label picker buttons toggle label strings in `Labels` field (CSR, Late, DigLead, FirstAider)
- [ ] FirstAider on duty is a separate Entry label. Check certification against the session date.
- [ ] Icon updates in entry card immediately after save
- [ ] **Check In** can save Edit Entry (e.g. tick Checked In or a label) without touching Cancel Booking
- [ ] A checked-in entry with the Hours box cleared saves as 0 hours (no "Hours must be a non-negative number")
- [ ] Admin and Check In can cancel a booking and un-cancel it (Cancel Booking, `cancelEntries`); the original cancellation date is kept when saving an already-cancelled entry
- [ ] Delete Entry shows for Admin only (`deleteEntries`), and only on a cancelled entry; Check In gets 403 from `DELETE /api/entries/:id`

### H11. Delete entry
- [ ] Entry detail → red Delete button → confirmation
- [ ] `DELETE /api/entries/:id`
- [ ] Redirects to session detail or profile

### H12. Set default hours (bulk)
- [ ] Session detail → "Set Hours" button → modal with hours input (defaults to session length, 3 when unset)
- [ ] Applies to checked-in entries where hours = 0
- [ ] Admin on past session: Set Hours enabled; applies to all active entries without hours (marks checked in)
- [ ] Check In on past session: Set Hours disabled when no checked-in entries without hours
- [ ] Multiple `PATCH /api/entries/:id` calls in parallel
- [ ] Does not overwrite entries with existing hours

### H13. Refresh session (bulk)
- [ ] Session detail → "Refresh" button
- [ ] `POST /api/sessions/:group/:date/refresh`
- [ ] Admin on past session: Refresh enabled; Check In on past session: button disabled, API returns 400
- [ ] Adds missing regulars, syncs Eventbrite attendees (with `EventbriteAttendeeID`), tags #NoPhoto
- [ ] Shows summary: "Added: X regulars, Y from Eventbrite, Z new profiles, W #NoPhoto"

### H14. Create volunteer
- [ ] Add entry page → "Add New" button → modal with Name (required), Email
- [ ] `POST /api/profiles` — `{ name, email? }`
- [ ] Profile created and selected for entry creation

### H15. Edit profile
- [ ] Profile detail → pencil icon → modal with Name, Email, Match Name, Username (admin-only), Is Group
- [ ] `PATCH /api/profiles/:slug` — `{ name?, email?, matchName?, user?, isGroup? }`
- [ ] Username field hidden for Check In Only users
- [ ] Username value persists after save and reload

### H16. Delete profile
- [ ] Profile detail → Delete button (only shown if profile has no entries)
- [ ] Transfer button hidden on an Admin’s own Profile
- [ ] `DELETE /api/profiles/:slug`
- [ ] Redirects to volunteers listing

### H17. Transfer profile
- [ ] Admin can transfer another Profile, including one with Records but no Entries
- [ ] Search target → select → confirm
- [ ] `POST /api/profiles/:slug/transfer` — `{ targetProfileId, deleteAfter? }`
- [ ] Check every Entry and Record moves to the target. Duplicate Regulars for the same Group are skipped. Check for overlapping session Entries.
- [ ] A Record added directly in SharePoint just before a Transfer is moved too, and Delete refuses a Profile with a Record added that way (both read Entries, Regulars and Records fresh, not from the cache)
- [ ] Simulate a new Record arriving during Transfer with source deletion selected. Verify the source remains until all links are safely transferred. Test a failed write and retry.
- [ ] After Transfer compare the Profile chip, Tools export and entry flags for an older acceptance with a higher ID and a newer withdrawal on the same day.
- [ ] Redirects to target profile (new ID-appended slug)

### H18. Inline hours editing (profile detail)
- [ ] Admin: hours input shown on all profiles, change value → `PATCH /api/entries/:id` → persists on reload
- [ ] Check In: hours input shown only on own profile (profileSlug match)
- [ ] Check In: hours displayed as plain text on other profiles
- [ ] Invalid value (negative) → reverts to original
- [ ] Clicking the entry card still navigates to entry detail

### H19. Toggle regular
- [ ] Profile detail → group hours section → check/uncheck regular checkbox
- [ ] Check: `POST /api/profiles/:slug/regulars` — `{ groupId }`
- [ ] Uncheck: `DELETE /api/regulars/:id`

### H20. Create record
- [ ] Profile detail → Records → "+ Add" → modal with Type, then that Type's States, Date (today by default)
- [ ] `POST /api/profiles/:id/records` — `{ type, state, date? }`; returns the saved Record with its label and style
- [ ] Record appears in pills list

### H21. Edit record
- [ ] Profile detail → click record chip → modal with State (the Record's Type's States), Date, Notes
- [ ] PATCH the selected item. A decision without a date, an unknown intent and Notes over 255 characters each return 400. A correction can retain the existing date.
- [ ] Change State on an existing item and confirm. The same ID shows the saved State and Date. Cancelling leaves the item unchanged.
- [ ] Add a renewed card or certificate. Verify both IDs remain available, the Profile shows the latest item and session icons respect each period. Check the [worked examples](../features/records/examples.md).
- [ ] Select individual items for Records CSV. Verify Date, Start, End, Subtype and multiline Notes. Check the Tools summary separately.
- [ ] Add an item and change its State. Check both Decisions point to the same Record ID with the resulting State, Date and Source Tracker. Correct only Notes, Subtype or period dates. Expect no additional Decision and no change to Date.
- [ ] Follow the [membership example](../features/records/examples.md#charity-membership). Apply alone never grants membership. Admit sets Start and End preserves Start. Verify dates before admission, within each period and between periods after rejoining. Bulk must preserve the original ID and dates when creating a new period.
- [ ] Test Decline and Refuse separately. An applicant remains refused while appealing. A member remains admitted during proposed removal. Neither process changes the dates while pending. Hours alone cannot change membership. Flag uncertain dates for review.
- [ ] Verify a First Aid certificate with a Date different from its issue and expiry dates. Passing expiry changes the display without a Decision.
- [ ] Confirm twice on the same day. Both genuine submissions have separate audit references. Cancelling or saving an unchanged correction adds nothing.
- [ ] Edit Record shows Notes; a saved note shows again on reopening Edit, and clearing it saves empty

### H22. Delete record
- [ ] Profile detail → edit record modal → Delete button → confirmation
- [ ] `DELETE /api/records/:id`

### H22b. Collect consent (Check In / Admin / Self-Service)
- [ ] Profile detail → Records → "Collect Consent" button visible (Check In or Admin)
- [ ] Click → `/profiles/:slug/consent` — shows volunteer name; Submit disabled
- [ ] Tick Privacy only → Submit enabled; submit → Privacy Consent: Accepted, Photo Consent: Declined
- [ ] Tick both → submit → both Accepted
- [ ] Return to profile → record chips show the updated State and today's date
- [ ] Submit a [complete consent request](../api.md) with Privacy true and Photo false. Expect 200. Check the [worked example](../features/records/examples.md#consent) for reconfirmation, withdrawal, reacceptance and new terms. Verify stable IDs for each Type and version, including across email changes. Start and End stay blank.
- [ ] `POST /api/profiles/:id/consent` — `{ privacyConsent: false }` → 400 (privacy required)
- [ ] **Entry detail consent button** (Check In / Admin): visible when the latest Privacy Consent is missing or declined, hidden on Accept
- [ ] Entry detail consent button: clicking navigates to `/profiles/:slug/consent`
- [ ] **Self-Service**: consent button visible on own entry detail when no privacy consent signed
- [ ] Self-Service: clicking navigates to `/profiles/:slug/consent`; can submit successfully
- [ ] Self-Service: `POST /api/profiles/:id/consent` for own profile → 200
- [ ] Self-Service: `POST /api/profiles/:id/consent` for a different profile ID → 403

### H23. Bulk add records
- [ ] Volunteers page → Advanced → no checkboxes ticked → "Add Records" → modal shows count of filtered individuals (groups excluded)
- [ ] With checkboxes ticked → "Add Records (N)" → modal shows count of selected individuals only
- [ ] Try a selection containing a Profile with two awards, or a new certificate without an expiry. Verify the message identifies the Profile and no selected item has changed.
- [ ] `POST /api/records/bulk` accepts `{ profileIds, type, state, date? }` and offers all configured States for the Type.
- [ ] A successful batch counts each Profile once, closes the modal and reloads the list.
- [ ] Verify the selected Profiles show the saved State and Date. Unselected Profiles and unrelated items remain unchanged.

### H23b. Bulk send email (admin)
- [ ] Profiles page → select profiles with emails → "Send Email" enabled; profiles without email excluded from count
- [ ] Modal: template dropdown lists the Profile templates from the Templates list (spinner while loading); Send disabled until one is chosen; preview checkbox defaults on
- [ ] Preview: `POST /api/profiles/bulk-email` with `{ profileIds, templateId, preview: true }` → one email to signed-in admin
- [ ] Send: `POST /api/profiles/bulk-email` — `{ profileIds, templateId, preview? }`; sends to all selected profiles with email
- [ ] A Session template's ID is refused (400)
- [ ] Group profiles and profiles without email skipped (`skipped` count in response)
- [ ] Arrives from the `TRACKER_SHARED_MAILBOX` setting

### H23e. Contact address
- [ ] About box, *Contact us* on the sign-in page, access-denied page and profile tasks all show/open this environment's mailbox (`TRACKER_SHARED_MAILBOX`: `preview.tracker@` on the preview, `tracker@` on production)
- [ ] Emails arrive from that mailbox, and replying addresses it

### H23d. Email safe list (preview and local only)
- [ ] Sign-in code to your own `TRACKER_ADMIN_USERS` account, or an address on your own profile → arrives
- [ ] Sign-in code to any other volunteer's address → login page shows "Preview only sends email to its admin users…" naming the address; nothing sent
- [ ] Session email (`POST /api/entries/:id/notify`) to a volunteer, preview unticked → 403 with the same message; with preview ticked → arrives at your address
- [ ] Bulk send with any non-safe recipient selected → refused as a whole (403), nothing sent
- [ ] **Exchange backstop:** add an address of yours that is **not** in `test.tracker@` to your own profile's emails, so the app lets it through. Send yourself a sign-in code to it → nothing arrives, and `preview.tracker@`'s inbox gets a rejection quoting the *Tracker (Preview) Restriction* rule. Remove the address again afterwards
- [ ] Production unchanged: emails to volunteers still sent
- [ ] Preview registration switched off (2am run, or *TrackerPreviewDeactivate → Run trigger*), signed in: the preview says *DTV Tracker (Preview) is not enabled for users to sign-in. This happens each night as an extra security precaution. Ask your admin to activate the Entra ID Enterprise Application via properties.*, not "try again in a minute"

### H23c. Bulk add entries (admin)
- [ ] Volunteers page → select individual profiles → "Add Entries" enabled (groups excluded)
- [ ] Modal: session dropdown lists future sessions only, next session first (`date — group name`)
- [ ] `POST /api/entries/bulk` — `{ profileIds, sessionId }`; past session → 400
- [ ] Profiles already on session skipped (including cancelled bookings — cancellation left in place); returns `{ created, skipped }`
- [ ] On success: modal closes, selection cleared, profile list reloads

### H24c. Records page (admin)
- [ ] Paste two paragraphs into Notes on a test certificate. Save and reload. Check the blank line appears on the card and in Edit. Download the selected Record and check Notes occupies one CSV cell.
- [ ] Menu shows **Records** for Admin only; Check In opening `/records` is turned away, and `GET /api/records` returns 403 for Check In and Self-Service
- [ ] Lists every Record (same total as the Records list in SharePoint), sorted by Type then Profile name; each card: Type with the Profile's name below (and Notes, if any) on the left, State with the Date below on the right; State green for Invited and Accepted, black otherwise
- [ ] Type and State filters; FY is on the Record's Date: All FY, each FY the Records' Dates fall in, Rolling (the year up to today) and Future (today or later), each only when it would show a Record; Records with no Date only under All FY
- [ ] Filters cascade (each offers only what the others leave) and are kept in the address; Share copies the filtered link
- [ ] Select all / tick cards: the count shows `n / total records`; changing filters drops ticked cards no longer shown
- [ ] **Download CSV** is disabled until a visible Record is selected. Select two Records for one volunteer and check that the file contains two rows in list order. Filter one out and download again to confirm it is excluded.
- [ ] Check the columns are Name, Email, Type, State, Date, Start, End, Subtype and Notes. State uses the saved name. Dates use YYYY-MM-DD. Missing fields stay blank and quoted or multiline Notes stay in one cell. The Tools summary export is unchanged.
- [ ] Edit Record (Admin): **View Archive** at the top (with View Profile on the Records page) opens the Records page for that Profile and Type, with the chip and Type filter set; from the Records page the filters change in place
- [ ] Profile page (Admin): Records header shows **View All**, which opens the Records page filtered to that Profile with a chip of its name; clicking the chip clears it; the filter is kept in the address. Check In doesn't see View All
- [ ] Click a card: Edit Record with the Profile's name as title and View Profile at the top; Save (State, Date, Notes) and Delete update the list

### H24b. Entries page (admin)

- [ ] Admin: "Entries" nav link visible in header; non-admin users (Check In, Self-Service, Public) do not see the link
- [ ] Navigate to `/entries` as admin → `GET /api/entries` called; entries list loads with totals ("N entries · H hours")
- [ ] Navigate to `/entries` as non-admin → 403 (API blocked by `require-admin.ts`)
- [ ] Notes search: type 3+ chars → results filter to entries whose notes contain the search term (case-insensitive)
- [ ] AccompanyingAdult filter: "Not empty" → only entries with an accompanying adult shown; "Empty" → only entries without
- [ ] Both filters combined: notes search + accompanying adult filter narrow results together
- [ ] Clearing filters restores full list
- [ ] Select All checkbox: selects all visible entries; Deselect All clears selection; count shown in action bar
- [ ] Clicking an entry row (non-edit mode) navigates to the session detail page
- [ ] "Edit" button on a row opens the `EntryEditModal`
- [ ] Edit modal: "View Profile" button visible and navigates to the profile detail page
- [ ] Edit modal: "View Session" button visible and navigates to the session detail page
- [ ] Edit modal: AccompanyingAdult dropdown shown only when `#Child` is in notes; populated with non-child adults from that session
- [ ] AccompanyingAdult dropdown hidden (FormRow disabled) when `#Child` absent; clearing `#Child` from notes resets `accompanyingAdultId` to null
- [ ] Save: `PATCH /api/entries/:id` called with `{ checkedIn, count, hours, notes, accompanyingAdultId }`; list updates in-place (no full reload)
- [ ] Save with changed notes that no longer match current filter: entry is removed from the visible list immediately
- [ ] Delete: confirmation dialog → `DELETE /api/entries/:id` → entry removed from list
- [ ] Profile filter chip: navigating from a profile warning link (`/entries?profileId=N&profileName=X`) shows a dirt-coloured "X ×" chip in the filter row; only that volunteer's entries are shown
- [ ] Clicking the chip's × button clears the profile filter and re-fetches all entries (per other active filters)
- [ ] `GET /api/entries?profileId=N` returns only entries for that profile
- [ ] Entry quality filter: with default FY **future**, the quality dropdown is hidden (no past-session errors in scope)
- [ ] Entry quality filter: with FY **All** or a past FY, dropdown appears when zero-hour past entries exist (options: Entry error / No entry error only)
- [ ] Entry quality **Entry error**: past, not-cancelled, and 0 hours (check-in state ignored)
- [ ] Entry quality **No entry error**: shows entries that are not past-session zero-hour rows (includes future bookings)
- [ ] Fix via edit modal (set hours > 0) or cancel → row leaves the active quality filter without full page reload
- [ ] Fix via **Cancel Booking** on edit modal (with `cancelled=false` list filter) → row removed from list immediately
- [ ] `entryQuality` preserved in URL when set; cleared when FY changes so the selected type no longer exists in data

### H30. Bulk tag sessions / CSV download
- [ ] Sessions page → Advanced → check 2–3 session cards → "Add Tags", "Update Project", and "Download CSV" buttons become enabled
- [ ] Click "Add Tags" → tag tree picker opens (same modal as session detail)
- [ ] Click "Update Project" → project dropdown with "No project" and all projects → Apply → `POST /api/sessions/bulk-project` with `{ sessionIds, projectId }` (null clears project)
- [ ] Modal title reads "Add Tag to N sessions"
- [ ] Select a tag → OK → `POST /api/sessions/bulk-tag` — `{ sessionIds: [...], tags: [{ label, termGuid }] }`
- [ ] Tags are merged with existing (not replaced); duplicate termGuids not added twice
- [ ] Sessions reload after; selected sessions now show the new tag
- [ ] Already-tagged sessions have that tag grayed out in the picker (opacity 0.4, non-clickable)
- [ ] Click "Download CSV" → downloads `sessions.csv` with columns: Date, Group, Name, Registrations, Hours, New, Children, Regulars, Financial Year
- [ ] CSV contains only the selected sessions (not all visible sessions)
- [ ] "Download CSV" button is disabled when no sessions are selected

### H24. Eventbrite sync — sessions
- [ ] Admin → "Refresh Events"
- [ ] `POST /api/eventbrite/sync-sessions`
- [ ] Shows "X events, Y matched, Z new sessions"
- [ ] Newly created sessions matched to a group have a blank Name (display title falls back to group name + date; no Eventbrite event title imported)
- [ ] Newly created session: Date field in SharePoint shows the correct calendar date (not one day early) — verifies noon UTC storage fix

### H25. Eventbrite sync — attendees
- [ ] Admin → "Fetch New Attendees"
- [ ] `POST /api/eventbrite/sync-attendees`
- [ ] Check the counts of sessions, new profiles, new entries and cancellations. New entries have EventbriteAttendeeID set. Both Fetch New Attendees and Session Refresh check consent even for existing Entries.
- [ ] Newly synced entry shows Eventbrite icon on session detail (driven by `EventbriteAttendeeID`, not Notes tag)
- [ ] Two attendees with same name but different emails → two separate profiles created; profile-level "Possible Duplicate" warning badge appears on entry cards (no `#Duplicate` Notes tag)
- [ ] Attendee name AND email both match an existing profile → same profile reused (email checked against all profile emails, not just the first)
- [ ] Attendee name matches existing profile, email is one of the profile's secondary emails → profile reused, no duplicate
- [ ] Attendee name matches existing profile with no stored email → email is backfilled on the existing profile, no duplicate created
- [ ] Attendee email matches an existing profile's email but name differs → name match used, not email; behaves by name logic
- [ ] Attendee name arrives as Python bytes (`b'PAUL' b'HARTWELL'`) → stored and matched as `PAUL HARTWELL`
- [ ] Transient Eventbrite 502 during fetch is retried; persistent 502 shows a short unavailable message (no HTML dump)
- [ ] Triggering sync while one is already running returns 409 "Sync already in progress" (second request rejected immediately)

### H25b. Eventbrite consent
- [ ] Process an existing Entry with a missing consent answer. Check Privacy and Photo independently. Retry after a partial failure without duplicating the Profile, Entry or successful answer.
- [ ] Import an older acceptance after a newer withdrawal. Preserve the withdrawal and append only the missing historical Decision. Repeat through Session Refresh, Tools and nightly sync in different orders.
- [ ] Exercise an equal timestamp, different Source, different State, two times on one day and concurrent retries. Verify the [Eventbrite audit key](../features/records.md#eventbrite-submissions). An unavailable audit lookup must be reported.
- [ ] Confirm an unrecognised answer cannot manufacture a withdrawal. Check Profile warnings after each route.

### H26. Nightly update (scheduled)
- [ ] `POST /api/eventbrite/nightly-update` with `X-Api-Key` header
- [ ] Returns `{ summary: "..." }` suitable for email notification; includes cache warmup line
- [ ] Azure Logic App calls `/api/eventbrite/nightly-update` daily at 05:30 UTC
- [ ] Concurrent call (second request while first still running) returns 409 — prevents duplicate entries from Logic App retries

### H27b. Profile stats warnings
- [ ] After `POST /api/profiles/refresh-stats`, a profile whose Title matches another profile has `"Possible Duplicate"` in its stored `Stats.warnings` array (verify in SharePoint or via `GET /api/profiles`)
- [ ] After refresh, a profile with an active entry containing `#child` in Notes but no `AccompanyingAdultLookupId` has `"Child No Adult"` in `Stats.warnings`; the warning URL includes `profileId` and `profileName` query params
- [ ] After refresh, a profile with a future booking but no accepted Privacy Consent has `"No Consent"` in `Stats.warnings`
- [ ] After refresh, a profile with a future booking and Accepted Privacy Consent does **not** have `"No Consent"` (Photo Consent Declined is OK — use noPhoto badge instead)
- [ ] After refresh, a profile with no future bookings does **not** have `"No Consent"` (past sessions only)
- [ ] After refresh, a clean profile (no duplicates, no unassigned child entries, consent present) has `warnings: []`
- [ ] Fixing the condition and re-running refresh removes the warning

### H27c. Entry labels
- [ ] Session detail → edit entry modal → label picker shows CSR, Late, DigLead buttons always; FirstAider only when profile has a valid FA cert
- [ ] Toggle CSR → `PATCH /api/entries/:id` sends `labels: ['CSR']`; CSR icon appears on entry card
- [ ] Toggle CSR off → `PATCH` sends `labels: []`; CSR icon removed
- [ ] Regular label set automatically on entry when session refresh adds a regular volunteer to a **future** session; Regular icon visible on their entry card
- [ ] Session refresh on a **past** session does **not** set Regular label
- [ ] New badge shown for a volunteer whose first-ever session ID matches the current session (from `profile.stats.sessionIds[0]`)
- [ ] NoPhoto badge shown for a volunteer without Accepted Photo Consent (live from `profile.stats.noPhoto`)

### H27. Clear cache
- [ ] Tools page (`/tools`) → SharePoint section → "Clear all server caches" → success message; `POST /api/cache/clear` (legacy `/admin` redirects here)
- [ ] Forces fresh data on next request (list cache, column schema, taxonomy, media bytes, cover image bytes, project doc bytes); Term Store picker tree reloads in the current browser tab (no full page refresh required)

### H28. Upload button (entry detail — check-in/admin)
- [ ] Entry detail → "Upload" button visible for Admin and Check In; hidden for Self-Service (`checkin-only` class)
- [ ] Click button → browser navigates directly to `/upload?entryId=:id` (no API call, no intermediate step)
- [ ] Self-service user on **session detail** page: "Upload" link rendered next to their own entry (if they have one); navigates to `/upload?entryId=:id`
- [ ] Self-service user on **entry detail**: Upload button not visible

### H29. Volunteer photo upload page (`/upload`)
- [ ] Visit `/upload?entryId=:id` in incognito (no session) → redirected to `/login` with `returnTo` preserving upload URL
- [ ] Visit with no `entryId` param or non-numeric ID → error: "No upload link found. Please use the link from your session page."
- [ ] Visit with valid `entryId` for a different volunteer (self-service wrong account) → error: "This upload link is not for your account."
- [ ] Visit with non-existent `entryId` → error: "Upload link not found. Please check the link and try again."
- [ ] Valid `entryId` → `GET /api/entries/:id/upload-context` → shows volunteer name and session name; no code entry step
- [ ] Self-service: `GET /api/entries/:id/upload-context` for another volunteer's entry → 403
- [ ] Select 2–3 photos → Upload button label updates to "Upload N files"; button enabled
- [ ] Upload → each file shows "✓ Uploaded" status; non-supported file (e.g. PDF) shows "✗ Failed"
- [ ] Files appear in SharePoint Media Library at `{groupKey}/{date}/`
- [ ] Completion step shows file count ("N files uploaded") and "View session gallery" link
- [ ] Self-service completion note mentions photos stay private until marked public; check-in/admin note says photos are added to the gallery
- [ ] Selecting a video file shows info banner (video stored but not yet viewable in Tracker); photos-only selection does not
- [ ] Self-service upload → SharePoint media item `IsPublic` false
- [ ] Check-in/admin upload → SharePoint media item `IsPublic` true
- [ ] "View session gallery" link navigates to the correct session detail page
- [ ] `POST /api/entries/:id/photos` — self-service for another volunteer's entry returns 403

### H30b. Session gallery (session detail)
- [ ] Session detail with uploaded photos: cover image appears above the carousel; thumbnail strip below
- [ ] Clicking a thumbnail opens the lightbox
- [ ] Lightbox: left/right navigation works; close button (or Esc) dismisses
- [ ] Video items in the gallery have a play-button overlay on the thumbnail; clicking opens lightbox and video plays inline
- [ ] `GET /api/media/:itemId/stream` redirects to download URL for authenticated users
- [ ] Public (unauthenticated) users: gallery only shows items where `IsPublic = true`; private items not visible
- [ ] Public: `GET /api/media/:itemId/stream` for a non-public item → 403
- [ ] Admin/Check In: lightbox shows "Public gallery" checkbox and title/alt-text input per item
- [ ] Toggling "Public gallery" checkbox calls `PATCH /api/media/:itemId` — `{ isPublic: true/false }`; change persists on reload
- [ ] Admin/Check In: can set cover image via lightbox "Set as cover" control; cover updates above carousel
- [ ] **Cover + private (invalid)**: session cover points at a photo with `IsPublic` false (e.g. after stale gallery + accidental save) → edit modal shows Public off and Cover on, both checkboxes enabled, hint shown, **Save disabled**, **Delete disabled** → tick Public → Save enabled, Delete still disabled → save → file public and still cover; or untick Cover → Save and Delete enabled → save → private and not cover
- [ ] `PATCH /api/media/:itemId` for Self-Service → 403 (Check In / Admin allowed)
- [ ] **Media cache**: loading session detail twice → second load shows `[Cache] Hit: media_folder_*` in server logs (no repeat Graph call)
- [ ] **Media cache bust**: upload a photo to a session → immediately reload the session gallery → new photo appears (cache was busted by upload)

### H30c. Standalone media gallery (`/media/`)

- [ ] Visit `/media/` without login → redirected to `/login`
- [ ] Visit `/media/` logged in → page loads; sessions with photos appear as a horizontal carousel
- [ ] Each carousel slide shows the session cover image, date, and group name as a caption
- [ ] Clicking a session slide navigates to `/media/session.html?groupKey=…&date=…`
- [ ] Sessions with no photos (`mediaCount === 0`) do not appear in the library

**Session gallery (`/media/session.html?groupKey=…&date=…`):**
- [ ] Visit without login → redirected to `/login`
- [ ] Valid `groupKey` + `date` → session gallery loads; all photos/videos appear as carousel slides
- [ ] Carousel scrolls freely with momentum (multiple slides per swipe); centred slide is full-brightness
- [ ] Non-selected slides are dimmed; centred slide shows caption overlay (`N / total`)
- [ ] Clicking any slide opens the lightbox at that item
- [ ] Lightbox: left/right navigation, Esc to close, video plays inline
- [ ] Prev/Next nav buttons: disabled at start/end of carousel; enabled when scrollable
- [ ] Arrow-key navigation (left/right) scrolls the carousel
- [ ] Breadcrumb: Home > Media (Home links to `/`, Media links to `/media/`)

### H32. Session email (templates from the Templates list)
- [ ] Session detail → "Send Email" → template dropdown lists the Session templates (spinner while loading); Send disabled until one is chosen
- [ ] `POST /api/entries/:id/notify` with `templateId` of a Session template — email sent to volunteer; a Profile template's ID is refused (400)
- [ ] Change a row's Subject in SharePoint → the next send uses it within 5 minutes (straight away after Tools → *Clear all server caches*)
- [ ] Add a new Session row → it appears in Send Email
- [ ] Pre-Dig includes dig clothing/tools guidance; Pre-Social does not
- [ ] Send All sends to each entry with an email address
- [ ] Description block present when session has notes; absent when no notes
- [ ] Regular block shown for regular volunteers; absent otherwise
- [ ] Child block shown when entry has accompanying child name; absent otherwise
- [ ] Templates page (`/templates`, Check In and Admin; menu *Templates*): every template as a card (name, subject, first lines of its text); filter *Show all* / *Sessions* / *Profiles*, kept in `?context=`
- [ ] *View* → the template's page: the standard 2:1 header (what it's for; action area with Share, and Edit for Admins), *Subject* / *HTML* / *Text* and *Preview* / *Source*: each rendered from made-up data, or the template's own source in a read-only box; a Handlebars mistake shows the error instead of failing
- [ ] *Preview / Source / Help*: *Help* lists the template's context variables (Session and Profile differ) and the Handlebars basics, to copy; the version on the left stays chosen
- [ ] Admin: *Source* boxes for Subject, HTML and Text are editable; *Cancel* and *Save* at the bottom right (both off until something's changed): Save saves all three, Cancel puts back what was last saved; the preview re-renders, and a Handlebars mistake shows its error in the preview while the source keeps what was typed. Check In: read-only, no Save
- [ ] Unsaved template edits: leaving by a link or Back asks to confirm (Cancel stays, edits kept); closing or reloading the tab gives the browser's *Leave site?*; no warning once saved or with nothing changed; *Edit* with unsaved Source edits asks to discard them (Cancel keeps them and doesn't open Edit)
- [ ] Admin (switched to Admin): Templates → *New template* (Name, Subject, Context) → creates it and opens its page; *Edit* changes name, subject and context; *Delete* (in Edit) confirms, deletes and returns to Templates. Check In: no *New template* or *Edit*
- [ ] `POST /api/templates`, `PATCH` and `DELETE /api/templates/:id` — `editTemplates` (Admin); Check In → 403
- [ ] Self-Service and Public: `/templates` → forbidden / sign-in; `GET /api/templates` → 403

### H31. Backup export
- [ ] Tools page (`/tools`) → "Export Backup" button → `POST /api/backup/export-all`
- [ ] Returns summary with file counts and timestamp; displayed in admin page
- [ ] Files written to `Backups/` folder in Shared Documents on the Tracker site
- [ ] Unchanged files are skipped (SHA-256 diff check) — re-running immediately results in 0 updated files
- [ ] API key auth: `POST /api/backup/export-all` with valid `X-Api-Key` succeeds without session
- [ ] Backup runs automatically during the nightly `POST /api/eventbrite/nightly-update`; result included in summary email

---

## MEDIUM PRIORITY — Read Operations

### M1. Dashboard stats
- [ ] `GET /api/stats` — returns thisFY and lastFY stats (groups, sessions, hours, volunteers)
- [ ] Progress bar reflects FY elapsed time
- [ ] Nav cards show correct counts

### M2. Health check
- [ ] `GET /api/health` — returns `{ success: true }` (no auth required)
- [ ] If `TRACKER_ENTRA_CLIENT_SECRET` is expired, pages that load list data show **Entra ID secret needs updating, see readme.** (not a raw AADSTS dump or status-only text)

### M3. Groups listing
- [ ] `GET /api/groups` — all groups with regulars counts
- [ ] Groups display as 3-column grid (1-column on mobile); sand background on cards
- [ ] Cards show: display name, Eventbrite icon (if linked), description (3-line clamp), regulars/sessions/hrs stats stacked left, View button bottom-right
- [ ] Hours shown as rounded integers (no decimals)
- [ ] Bottom padding present (cards don't sit flush against footer)

### M3a. Projects listing
- [ ] `GET /api/projects` — all projects (public)
- [ ] Projects page: FY filter, session/hours totals from linked sessions
- [ ] FY filter *Future + New*: only projects with a session still to come, or no sessions at all
- [ ] Status filter (multi-select, `MultiSelectFilter`): closed it shows *All statuses*, *All hidden*, or the shorter list: the ticked ones (*Show: No status, Closed*; a tie names these) or the crossed-out ones (*Hide: Closed*); open, *All statuses* then each status as a text checkbox, *Closed [x]* (no Unicode ✓/✗), plus statuses found on projects that are no longer column choices, and *No status*; picking one flips it to *[ ]* and hides those projects, picking it again shows them; the last *[x]* is greyed and can't be unticked (an address hiding every status shows *All hidden* and no matches, without breaking); *All statuses* ticks every box again; kept in the address as one `hide` per status (`?hide=Closed&hide=__none__`), so a status with a comma survives a shared link
- [ ] Filters cascade as on Sessions: Status offers only the statuses (and *No status*) on projects the FY and tag filters leave, plus any crossed out; FY only periods with projects for the Status and tag chosen; tags only those on projects Status and FY leave
- [ ] Tag filter (as on Sessions): pick a tag → projects with it or a tag beneath it; *No tags* → untagged projects; kept in `?tag=`; only tags on the listed projects are offered (tags stored as the term's own name are matched by term ID)
- [ ] FY *Show all trails* (`?fy=trails`, the default when the address has no `fy`): all years; cards grouped by trail (second-level tag) in tag order under small green headings per top-level tag (each a link setting the tag filter), each empty trail as a *No matches* card in its place (lighter background, `XC › Adit`, a + for *Add New* with that trail pre-set), *(No location)* last; the tag filter narrows them; any year or *Future + New* hides them
- [ ] Action bar for everyone: Share, project and hour totals
- [ ] Download (everyone, public included) → *Projects by location* CSV of the projects and *No matches* trails the filters show; for Admin, of just the ticked ones when anything's ticked (Location, Top level, Trail, Tag, Project, status, sessions, hours, Documents Yes/No, timing None/Future/Past, first, next and last session, link, Description on one line, cut to 100 characters ending ` ...`), a *No matches* row per ticked trail (sessions, hours and link blank), *(No location)* last; if the documents check fails, the bar says so and nothing downloads; `GET /api/projects/documents` works logged out and lists only current projects (not a deleted project's leftover folder)
- [ ] Admin (*Bulk actions*, `bulkEditProjects`): *Select* / *Select all* on project and trail cards; the bar shows selected / total. Check In, Self-Service and public: no Select, the bar shows totals only
- [ ] Admin: *Set status* (off until projects are ticked) → modal with *No status* and the Status choices → Apply sets it on the ticked projects (trail cards ignored), clears the selection and refreshes; `POST /api/projects/bulk-status` `{ projectIds, status }` (`bulkEditProjects`; Check In → 403; a status not among the choices → 400; an ID that isn't a whole number (`1.5`, `"12"`) or isn't a project → 400, nothing changed)
- [ ] Check In and Admin: "+" → New Project modal (Display Name and Key both required; Create disabled until both filled; Status, then Tag (one tag, *No tag* by default) at the bottom) → navigates to detail
- [ ] Project detail → Edit (Check In and Admin, `editProjects`): Status and Tag at the bottom; set, change and clear them; Delete in Edit for Admins only (`deleteProjects`; Check In: no Delete; `DELETE /api/projects/:key` → 403). The tag shows on the page read-only (no *+ Add tag*). Self-Service and public: no Edit; `PATCH /api/projects/:key` → 403 (401 logged out); more than one tag → 400
- [ ] Cards show display name, trail (under the name), description, status (if set), sessions/hrs for selected FY
- [ ] Dropdown lists (`useDropdownPanel`: tag picker, profile picker) are never cut off by a modal and open above their box when near the bottom of the screen, desktop and phone (keyboard up): Projects/Sessions tag filters, New/Edit Project, Add Tags, Add Entry, Transfer; Escape or a click outside closes; only one open at a time

### M3b. Project detail
- [ ] `GET /api/projects/:key` — live all-FY session/hour totals + linked sessions (sessions with `ProjectLookupId` set in SharePoint)
- [ ] Totals box: Status first when the project has one (left out when not set), then Sessions and Hours (all linked sessions, all FYs)
- [ ] `GET /api/projects/:key/attachments` — `DocsTreeNode[]` tree; file `url` like `/projects/{key}/docs/{slug-path}` (not SharePoint `webUrl`); subfolders shown as nested sections
- [ ] Project detail Documents card: root files listed **above** folder headings; files and folders alphabetically sorted at each level
- [ ] Documents section title matches Totals hero font (dark, not gold); folder headings one step smaller
- [ ] SharePoint subfolders under `Projects/{key}/` appear nested (e.g. `drafts/`, `sketches/`) with files inside each section
- [ ] **Public**: open a document `url` while logged out — file loads via app proxy (PDF/images inline); no SharePoint sign-in
- [ ] Governance PDF under `Docs/Projects/…` opens at `/docs/projects/…/file.pdf` (not caught by project proxy)
- [ ] Upload/delete project doc — list updates; re-open same `url` shows new file or 404 after delete
- [ ] Project detail, everyone (public included): Documents card beside Totals; *No documents yet.* when the folder is empty or missing; no Upload docs or × without `uploadProjects`
- [ ] Admin (`uploadProjects`): Upload docs button; files appear as lozenges; × removes file. Check In: no Upload docs or ×; the upload page → Forbidden; `POST /api/projects/:key/attachments` → 403
- [ ] Upload a test PDF via admin or SharePoint; document link opens
- [ ] Header: description, metadata tags (check-in can edit tags)
- [ ] Groups (everyone, above Linked sessions; the layout of Repeats and Regulars): each group with a linked session and its hours, most hours first; each a link (opens in a new tab, address can be copied) → the group page; none → *No groups have worked on this project yet.*
- [ ] Carousel: cover photos from linked sessions (newest first)
- [ ] Admin: edit display name/key/description (display name required; Save disabled if empty); renaming key to an existing project key returns 409; delete project
- [ ] Admin: rename project key when documents exist — `Projects/{old}/` folder moves to `Projects/{new}/`; documents still listed and `/projects/{new}/docs/…` URLs work

### M4. Group detail
- [ ] `GET /api/groups/:key` — stats, regulars, sessions for the group
- [ ] Stats: Sessions, Hours, Entries

### M5. Sessions listing
- [ ] `GET /api/sessions` — all sessions (includes `metadata` tags array)
- [ ] Sessions display as 3-column grid (1-column on mobile); sand background on cards
- [ ] Cards show: group name, date, description (3-line clamp), availability, View button
- [ ] Bottom padding present (cards don't sit flush against footer)
- [ ] Text search (min 3 chars) filters by session title and description
- [ ] Calendar view shows sessions as dots; clicking navigates to that date range

### M6. Session detail
- [ ] `GET /api/sessions/:group/:date` — entries with badges, tags, check-in status
- [ ] Stats: Registrations (or Attendees if past), Hours

### M7. Entry detail
- [ ] `GET /api/entries/:group/:date/:slug` — entry with volunteer info, hours, notes
- [ ] All emails shown as individual `mailto:` links for authenticated users; hidden from public
- [ ] Profile with comma-separated emails in SharePoint → multiple mailto links shown

### M8. Volunteers listing
- [ ] `GET /api/profiles` — all volunteers with hours, records, membership status
- [ ] `GET /api/profiles?group=X` — filtered by group attendance
- [ ] `GET /api/groups` — populate group dropdown
- [ ] `GET /api/profiles/records/options` — the States list, for the Add and Edit Record forms
- [ ] Warnings filter dropdown appears in the advanced filters row
- [ ] "All profiles" (default) — no filter applied; all volunteers shown
- [ ] "All warnings" — only volunteers with at least one warning shown
- [ ] "No warnings" — only volunteers with no warnings shown
- [ ] Selecting a specific warning (e.g. "Possible Duplicate") — only those volunteers shown
- [ ] Warnings dropdown only lists warning values that exist in the current filtered list
- [ ] URL query param `?warnings=Possible+Duplicate` persists on page reload and correctly pre-selects the filter

### M9. Profile detail
- [ ] In the Records Sandbox, verify a valid card alongside Ready to collect, a valid permit alongside Submit, and only the latest DofE award. Earlier awards remain in the full list.
- [ ] Check Parking Permit Accept with blank details, Submit with one or two registrations and rejection of a third line. Registration details appear on editable chips only.
- [ ] Confirm Edit on an ended membership explains how to rejoin. Cancel leaves it untouched. Add a new membership and verify the original period remains.
- [ ] `GET /api/profiles/:slug` — slug format is `name-id` (e.g. `gary-downs-42`); resolves correctly even when two profiles share a name
- [ ] `GET /api/records/options` — populate record dropdowns
- [ ] `GET /auth/me` — determines inline hours editing permissions
- [ ] All emails shown as individual mailto links (one per line)
- [ ] Profile with comma-separated emails in SharePoint → multiple mailto links shown
- [ ] Admin or Check In viewing a profile with warnings — warnings section appears in the right column (dirt background, white text) listing each warning
- [ ] Self-Service user viewing the same profile — warnings section absent
- [ ] Profile with no warnings — warnings section not rendered

### M10. Unmatched Eventbrite events
- [ ] `GET /api/eventbrite/unmatched-events` — events not linked to a session, with `time`, `length` and `seriesId`

### M11. App config
- [ ] `GET /api/config` — SharePoint site URL for admin page link

### M12. Cache stats
- [ ] `GET /api/cache/stats` — cache key information

### M13. CSV exports
- [ ] `GET /api/sessions/export` — downloads FE Hours CSV (this FY, past sessions)
- [ ] `GET /api/records/export` — downloads Records CSV with hours breakdown
- [ ] `GET /api/profiles/export?...` — downloads Profiles CSV with filter params

---

## LOW PRIORITY — UI-Only

### L1. Homepage personalisation

**As a self-service or check-in user with sessions:**
- [ ] Calendar shows a filled dot on dates where you have an entry (registered or attended)
- [ ] Calendar shows an outline dot on dates where your regular group has a session but you haven't joined
- [ ] Next button jumps to your next upcoming session; Last button jumps to your most recent session
- [ ] If you have no upcoming sessions, Next/Last fall back to global next/last
- [ ] Selected session card shows "Registered" pill for future sessions you're signed up to
- [ ] Selected session card shows "Attended · Nh" pill for past sessions you attended (checked in, with hours if set), or "Registered" if not checked in

**As a public or read-only user:**
- [ ] Calendar, Next/Last, and session cards behave exactly as before — no personalisation applied

**Calendar date query (`/?date=YYYY-MM-DD`):**
- [ ] Valid date with sessions opens that month with the date selected and sessions listed
- [ ] Valid date without sessions opens that month with the date highlighted (green); session panel empty; empty dates still not clickable
- [ ] Invalid or missing `date` query falls back to default next/last session selection

**Word cloud:**
- [ ] Homepage loads with top 5 tags visible by default (cloud still shows, just limited)
- [ ] Clicking Show History expands the full word cloud alongside the FY bar chart
- [ ] Clicking Hide History collapses back to top 5

### L2. FY filtering (client-side)
- [ ] Dashboard: This FY / Last FY toggle
- [ ] Groups: All / Last FY / This FY
- [ ] Sessions: Past / Last FY / This FY / Future
- [ ] Volunteers: All / Last FY / This FY
- [ ] Volunteers (Profiles): on a fresh visit (no Sessions page opened first) the FY dropdown lists every year volunteers have hours or sessions in, from Profile Stats, plus the current FY
- [ ] Profile detail: bar chart loads with no year selected (all entries shown); click a bar to select that FY; click selected bar again to deselect back to all
- [ ] Profile detail: Groups card remains visible when a FY is selected; hours figure updates to show hours for that FY (0 if none)
- [ ] Homepage nav cards (Sessions, Groups, Volunteers) link with `?fy=YYYY-YYYY` — clicking through applies the correct FY filter on the destination page

### L2. Volunteers advanced filters (client-side)
- [ ] Type: All / Individuals / Groups
- [ ] Hours: All / 0h / <15h / 15h+ / 15-30h / 30h+. Boundaries include the lower edge: exactly 15h shows in 15h+ and 15-30h; exactly 30h shows in 30h+ and 15h+, not 15-30h
- [ ] Record Type lists only Types the shown volunteers have a Record of (e.g. no DofE until someone has one); State lists only States they have, plus *No record* when it would match anyone
- [ ] State works without a Type: *Declined* shows everyone whose current Record of some Type is Declined; *No record* shows volunteers with no Records at all
- [ ] Type + State: that Type's current Record has the State; Type + *No record*: volunteers without that Type
- [ ] Changing other filters drops a Record choice that no longer has anyone (back to All); choices kept in the address
- [ ] Filters combine with AND logic
- [ ] Closing advanced section resets all filters and clears selection
- [ ] Opening Advanced shows checkboxes on all volunteer cards
- [ ] Checkbox toggles selection; "Add Records (N)" and "Download CSV" enable only when ≥1 selected
- [ ] "Select all" checks all visible volunteers; "Deselect all" clears; label toggles correctly
- [ ] Download CSV with selection → exports only selected volunteers (`?profileIds=...`)

### L3. Search
- [ ] Sessions page: min 3 chars, filters by title and description
- [ ] Volunteers page: min 3 chars, filters by name
- [ ] Add entry page: min 2 chars, filters by name/email
- [ ] Profile transfer modal: min 2 chars

### L19. Sessions advanced filters (client-side)
- [ ] Opening Advanced shows checkboxes on all session cards
- [ ] Group dropdown: shows only groups with sessions matching current FY + search + tag + project
- [ ] Project dropdown: **All projects**, **No project**, then only projects linked to sessions matching current FY + search + group + tag
- [ ] Tag dropdown (tree picker): shows only tags present in sessions matching current FY + search + group + project
- [ ] Selecting a group, project, or tag narrows the other dropdown options; clearing one filter re-expands the others
- [ ] Project filter in URL as `?project=` (`__none__` or project key); cleared when that project has no sessions under the current FY/filters
- [ ] Photos filter: **All sessions** (default); **Public photos** visible to everyone; **No photos**, **All photos private**, **No cover photo** visible to check-in/admin only
- [ ] **Public photos** filter (`media=public`): each session card shows cover image above the card (4:3 crop); filter still requires public cover selected in stats
- [ ] Photos filter URL param `?media=` (`none`, `allPrivate`, `noCover`, `public`); trusted-only values ignored for public users
- [ ] Photos filter only matches stored `stats.mediaStatus` (run session stats refresh after deploy to backfill)
- [ ] **No photos** (`media=none`): no images in folder — includes empty folders and video-only sessions (videos ignored in stats until #244)
- [ ] **No cover photo**: at least one public image, no cover lookup (`mediaStatus=noCover`, no `coverUrl`)
- [ ] If the active tag is not present in the newly selected group, tag is auto-cleared
- [ ] "Select all" / "Deselect all" respects current visible sessions
- [ ] "Make Public" enabled when ≥1 session checked; confirm modal → `POST /api/sessions/bulk-media-public` with `{ sessionIds }` → private media in those folders marked public; sessions list refreshes
- [ ] Closing Advanced clears selection and hides checkboxes

### L4. Sort
- [ ] Volunteers: A-Z / Hours (descending)

### L20. Taxonomy tag word cloud
- [ ] **Homepage**: Word cloud card appears below FY stats (requires sessions tagged with taxonomy tags); font sizes vary by hours; selecting a different FY from the bar chart updates the cloud
- [ ] **Homepage**: Clicking the already-selected FY bar navigates to `/sessions?fy=FY20XX&media=public` for that year (cover photos visible)
- [ ] **Group detail**: Word cloud card appears between FY bar chart and sessions list; selecting a different FY updates the cloud; selecting "All" hides the FY param (shows all-time for that group)
- [ ] **Profile detail**: Word cloud card appears between Groups card and Records card; FY filter change updates the cloud; selecting a group from the group dropdown updates the cloud (scoped to that group)
- [ ] **Hierarchy**: A parent tag (e.g. "DH") appears larger/darker than its children (e.g. "Sheepskull"), which appear larger than grandchildren — depth shown via colour and size
- [ ] **Tooltips**: Hovering a word shows the full path label and hours (e.g. "DH > Sheepskull — 45h")
- [ ] **Empty state**: If no sessions have taxonomy tags for the selected scope/FY, no word cloud card is rendered (not even an empty card)
- [ ] **Randomised order**: Reloading the page renders the word cloud in a different order each time (font size still reflects hours)
- [ ] **CSV download**: Clicking "Download CSV" button downloads a `.csv` file with Tag and Hours columns; all rows (not just visible ones) included
- [ ] **API endpoint**: `GET /api/tags/hours-by-taxonomy?group=xc&fy=FY2025` returns `{ success: true, data: [...] }` with correct aggregated hours per label
- [ ] If the Term Store lookup fails, check Preview logs for a single diagnostic with the operation, status, Graph error code, safe message and request ID when available. Check that the API response stays generic and that no request configuration, credentials, headers or signed links appear in the log.

### L5. SVG badge icons
- [ ] Member badge appears on current member Profiles only. Verify absence on Session and Entry views, including recent and past entries.
- [ ] No Discount Card or Parking Permit icon on Session or Entry views
- [ ] Group: green people — shown for group/company profiles
- [ ] Tooltips on hover
- [ ] Present on: volunteers, session detail, profile detail, entry detail

### L6. SVG tag icons
- [ ] Notes hashtags render as SVG icons (not emoji)
- [ ] FirstAider and NoPhoto appear red
- [ ] Tag toggle buttons use SVG icons on entry detail and add entry
- [ ] Active buttons highlighted with green border
- [ ] Replacing SVG in `/public/icons/` changes icon everywhere (no rebuild)

### L7. Icon legend (admin page)
- [ ] Shows all 12 icons with labels
- [ ] Card Invited in orange, FirstAider and NoPhoto in red

### L9. Description clamping
- [ ] Long session descriptions clamped to 3 lines with "Show more" toggle

### L10. Breadcrumbs
- [ ] Detail pages show trail (e.g. Home > Sessions > Session)
- [ ] Each level clickable

### L11. Dropdowns
- [ ] Click to open, click again or outside to close
- [ ] Active option highlighted

### L12. Modals
- [ ] Overlay dims background
- [ ] Cancel closes without changes
- [ ] Buttons disabled during processing

### L13. Live-save feedback
- [ ] Entry detail: green border flash on success, red on error

### L14. Responsive / mobile
- [ ] All pages usable on mobile (44px touch targets)
- [ ] Cards and filter rows stack vertically on narrow screens
- [ ] Modals fit small screens

### L15. Profile entries group filter (client-side)
- [ ] Group dropdown appears opposite "Entries" heading
- [ ] Options populated from FY-filtered entries (changes with FY filter)
- [ ] Selecting a group filters entries; "All Groups" shows all
- [ ] Entry count updates with filter

### L16. Favicon
- [ ] SVG favicon shown in browser tab on all pages
- [ ] ICO fallback works in older browsers

### L17. User info
- [ ] Header shows logged-in user name and Logout link
- [ ] `/auth/me` returns user details (no session check)

### L18. Upload and consent buttons (entry detail)
- [ ] Upload button positioned top-right of entry header card alongside h1
- [ ] Displays cloud-upload SVG icon + "Upload" label
- [ ] Upload button visible for Admin and Check In; hidden for Self-Service (checkin-only CSS class)
- [ ] Consent button (checkboxes icon + "Consent" label) shown next to Upload when volunteer has no Accepted Privacy Consent
- [ ] Consent button hidden when volunteer already has Accepted Privacy Consent
- [ ] Consent button visible for Admin, Check In, and Self-Service (`checkin-or-selfservice` / equivalent gating)

### L21. Facebook link preview (production)

Uses `FACEBOOK_APP_ID` from `backend/config.ts`. Test several public URLs after deploy.

- [ ] [Sharing Debugger](https://developers.facebook.com/tools/debug/) — **Scrape Again** after deploy; no missing `fb:app_id`
- [ ] `/` — site title and default description
- [ ] `/groups`, `/projects`, `/sessions` — list page titles
- [ ] `/groups/{key}`, `/projects/{key}` — entity name + description; image from latest public session cover when available
- [ ] `/sessions/{group}/{date}` — session title, description, public cover or logo
- [ ] `og:image` URL returns HTTP 200 for Facebook crawler

### L22. About modal build link

- [ ] Production: About → **GitHub** shows a 7-character commit and opens that commit on GitHub
- [ ] Preview: About → **GitHub** shows **PR #N · sha** and opens the pull request; the sha matches the commit named in the latest preview comment on the PR
### L23. Volunteer Wrap and December footer

- [ ] Open `/wrap` signed out. The standard sign-in returns you to your own Wrap.
- [ ] With the browser clock set just before and after midnight UK time on 1 April, reload `/wrap`. The title, hours and photos switch together from the previous calendar year to the current calendar year.
- [ ] The shared footer shows Christmas trees during December and hides them in January.
