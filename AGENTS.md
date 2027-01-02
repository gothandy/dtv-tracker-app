# AGENTS.md

Project context, ways of working and development guidelines for coding agents and people. This file is tool-agnostic and is the single source of truth. Tool-specific notes live elsewhere (Claude Code: [CLAUDE.md](CLAUDE.md)).

---

## Project Overview

A volunteer hours tracking and registration system for managing volunteer crews, events/sessions, and volunteer profiles. Integrates with SharePoint for data storage and Eventbrite for event management.

## Tech Stack

- **Backend**: Node.js 24 with Express 5, TypeScript for services/types
- **Frontend**: Vue 3 + Vite + TypeScript (mobile-first SPA)
- **Data Storage**: SharePoint Online lists via Microsoft Graph API
- **External Integration**: Eventbrite API
- **Hosting**: Azure App Service (Linux, Premium v3 P0v3, UK South). Production at https://tracker.dtv.org.uk; `preview` deployment slot at https://preview.tracker.dtv.org.uk
- **Identity**: Microsoft Entra ID (sign-in and Graph app credentials); GitHub Actions deploys with a federated managed identity (no stored secrets)
- **CI/CD**: GitHub Actions: `task/**` build and test; PRs deploy to the preview slot; `main` deploys to production
- **Scheduling**: Azure Logic App for the nightly Eventbrite sync
- **Local dev**: single Express server with Vite middleware at http://localhost:3000

## How we work

**Goal in sight, small steps forward.** Keep the end goal visible, but make each step as small as practically possible and leave things working after it. Judge a step against where we are now, not against the ideal: if it's a working improvement, take it. The ideal is where the steps lead.

### Standards first: use the shared code

**This is the most important rule in this file.** The tracker is an established app with a real user base. Its consistency is a feature: volunteers and staff learn one way of doing things and it works the same everywhere. Every change is built from the app's existing, shared code and patterns. **Anything that strays outside them needs great consideration and the maintainer's agreement before it's built.**

- **Find the pattern first, then copy it.** Before writing anything, find how the app already does the same kind of thing and do it the same way: page layouts (a detail page is 2:1, content left, action area right), action bars, Add / Edit / Delete modals (`ModalLayout`, `DeleteModal`, an *Add* and an *Edit* modal that mirror each other), form fields (`ModalFormInput`, `ModalFormSelect`…), buttons (`AppButton`), list filters, dropdowns (*Vue Frontend: Dropdowns*), permissions (`types/permissions.ts`), routes, repositories, stats. Search the code and the `/sandbox` pages; the nearest existing page or component is the template.
- **Share at the general level.** Don't reuse a context-specific component (e.g. `RegularItem`, a regular that's edited on click) outside its context because it looks right. Shared components are the general ones (`AppButton`, `LayoutColumns`, `MultiSelectFilter`). When two context components want the same look, ask whether a general component would be useful; if so both build on it, if not each follows the pattern on its own (e.g. `ProjectGroupItem`, a link, follows the regular card's look).
- **Don't invent UI or code patterns.** No new kinds of button, layout, navigation (e.g. a *Back to…* button), control or one-off styling. If the pattern seems to be missing, it usually exists under another name: look again.
- **A fix goes into the shared code, not around it.** When shared code falls short (e.g. a dropdown clipped in a modal), improve the shared piece so every use gets the fix, rather than patching one page. A quick local fix is the most common way the app drifts: it is the thing to be most wary of.
- **When something truly needs to differ,** stop and put it to the maintainer before building: what the existing pattern is, why it doesn't fit, and the options (extend the shared code for everyone vs a one-off), with their pros and cons. Once agreed, record the new pattern here so the next change follows it.
- **Workarounds for external systems count too:** e.g. sending users off to edit in SharePoint is a poor experience; the tracker should do the job itself, with its own patterns.

### Four levels of work

| Level | What it is | Where it lives | Done means | Who decides |
|---|---|---|---|---|
| **Principles** | Goals and rules for the whole app; reviewed occasionally, always applied | This file, [docs/](docs/), roadmap milestones | — | Maintainer |
| **Feature / PR** | A planned chunk of **releasable** work: consistent, explainable, meaningful, or hidden if unfinished | Issue(s) → `preview/<name>` branch → pull request → preview | Tested on preview, so merge to production | Maintainer merges |
| **Task** | Something **testable**: it works correctly, or a rapid feedback loop on a UI problem | `task/<name>` branch; a checklist item in the PR description | Seen working, so promote into the feature branch | Agreed together |
| **Commit** | A **reversible code step** inside the task loop | Commit on the task branch | Builds and tests pass | Whoever is coding |

### Branches and environments

| Branch | On push | Environment |
|---|---|---|
| `task/<name>` | Build and unit tests only (about 2 minutes) | None. Pull it to run locally if needed. |
| `preview/<name>` with a PR into `main` | Build, tests, deploy | **Preview**: https://preview.tracker.dtv.org.uk |
| `main` | Build, tests, deploy | **Production**: https://tracker.dtv.org.uk |

- **One PR at a time, tidy start.** As a general rule, finish and close the current PR, then delete its branches and other obsolete branches before starting another. Agree the scope of the next PR with the developer **before** creating any new preview or task branches. Exceptions are by explicit agreement. For exploratory work, a single PR may remain open while successive small, agreed changes are deployed to preview; avoid creating new branches for each follow-up unless a substantial separate task warrants one. Only the maintainer merges to `main`.
- **All work happens on the task branch.** Pull before starting, push when done, and fetch and rebase before pushing so nobody else's commits are lost.
- **Branches come in pairs with the same name:** `preview/<name>` holds the PR; `task/<name>` is where the work happens. Use a short name for the PR (e.g. `event-types`), so it's always clear which branches belong together and which can be deleted after merge.
- **Nobody commits directly to a `preview/` branch.** It only changes when a task is **promoted**: `task/<name>` is squashed into it as one commit with a clear message. Each promotion deploys to preview, so promote deliberately.
- **Merging to `main` redeploys production.** Keep merges to about one a day at most, group related changes into one PR, and always squash-merge. After merging, delete both `preview/<name>` and `task/<name>`.
- **Unfinished work merged to production must be hidden** (admin-only or behind a setting), never half-visible to volunteers.
- **Reversal:** commits can be undone freely; a promoted task is reverted on the `preview/` branch before merge; a merged PR is reversed by a new PR, never by rewriting `main`.
- **Write access means trusted maintainer.** Any PR from this repository deploys to a slot with the preview's credentials and a copy of real people's data, and anyone with write access could also change the workflows or push to `main`. Keep write access to a small, known group with two-factor authentication, and remove it when someone stops volunteering. The coding-agent apps (Claude, Codex) count as maintainers too: only the maintainer prompts them. **Merging to `main`** is always the maintainer's action. Preview deploys don't wait for approval, so prompt-driven work gets to the preview quickly; the preview is made safe by guards instead: its own registration that reaches only the preview's copy of the data and is switched off automatically every night, and email that only goes to the testers. Those guards are in code and settings, so a PR that changes them (`email-safe-list.ts`, `config.ts`, the workflows, `scripts/`) gets a careful review before it's promoted.
- **Preview is pre-production, not a test environment.** It has its own SharePoint site, a copy of live restored from backup, so changes there don't reach live; but the copy holds real people's data and email addresses. Two controls limit the harm: email is only sent to the testers (the environment's admin users and their own profile addresses; [docs/configuration.md](docs/configuration.md#email-outside-production)), and the Preview registration is switched off automatically every night at 2am, so the copy is only reachable on days someone switches it on ([docs/sharepoint-setup.md](docs/sharepoint-setup.md) section 6). Local development uses the same copy. The copy isn't going to be cleaned up: live data with these guards is the chosen approach, so treat both with production care. Details: [docs/azure-app-service.md](docs/azure-app-service.md).

### Planning a feature

- **Plan first.** Before writing code, explore the relevant code and existing patterns, then write the PR plan: the tasks as a checklist and a plain-English **What to check** list for testing on preview. Get the maintainer's approval before starting. For trivial changes, still explain what you'll do and why before acting.
- **Issues and milestones.** Work is tracked in [GitHub Issues](https://github.com/gothandy/dtv-tracker-app/issues), one milestone per roadmap priority. PRs reference the issues they close (`Closes #123`).
- **Tidy as you touch.** When a change touches code that breaks a rule in this file (e.g. a component calling `useViewer()`), fix it in the same change. If the same problem runs wider than the files being touched, raise a `tech-debt` issue for a full refactor rather than widening the change.
- **Tech debt is fixed in passing, not scheduled.** `tech-debt` issues have no milestone. When planning, search open `tech-debt` issues for the files and features being touched. Fold in fixes that are small and low-risk as an extra task and reference the issue; if a related fix is larger, name it in the plan and ask before including it.

### Documentation review after every task

Update whichever of these the change affects, in the same task:

- [AGENTS.md](AGENTS.md): project context, file structure, ways of working
- [docs/testing/full-regression.md](docs/testing/full-regression.md): add or update test cases
- [docs/permissions.md](docs/permissions.md): if roles or endpoint access change
- [docs/sharepoint-schema.md](docs/sharepoint-schema.md): if SharePoint fields change
- [docs/azure-app-service.md](docs/azure-app-service.md): if hosting, deployment or Azure setup changes
- [docs/access.md](docs/access.md) and the expectations in `scripts/access-report.ps1`: if any identity's permissions, site grants, mailboxes or keys change
- [readme.md](readme.md), [docs/configuration.md](docs/configuration.md), [docs/local-development.md](docs/local-development.md): if dependencies, configuration or setup change
- [GitHub Issues](https://github.com/gothandy/dtv-tracker-app/issues): new bugs, follow-ups, tech debt found along the way

History lives in pull requests, issues and `git log`; there is no separate progress log.

**Clear out, don't archive.** Delete files, code and docs that are no longer used rather than keeping "old" or "legacy" copies. Git history can always recover them.

---

## Current State

Feature-complete volunteer tracking application with:
- Entry point [app.js](app.js) checks settings, then starts the Express server [server.js](server.js), which loads compiled TypeScript routes; in dev integrates Vite as middleware (HMR at `:3000`); in production serves `frontend/dist/` as static
- Microsoft Entra ID authentication with session management ([backend/routes/auth/dtv.ts](backend/routes/auth/dtv.ts))
- TypeScript API routes split by domain ([backend/routes/](backend/routes/))
- API response types defining the HTTP contract ([types/api-responses.ts](types/api-responses.ts))
- TypeScript service layer with Graph API client ([backend/services/sharepoint-client.ts](backend/services/sharepoint-client.ts))
- Eventbrite API client for event and attendee sync ([backend/services/eventbrite-client.ts](backend/services/eventbrite-client.ts)); attendee names decoded on fetch (`b'Name'` → `Name`)
- Data layer handling SharePoint quirks, enrichment, and FY stats ([backend/services/data-layer.ts](backend/services/data-layer.ts))
- Repository pattern for each SharePoint list ([backend/services/repositories/](backend/services/repositories/))
- Auth middleware with session auth + API key bypass ([backend/middleware/require-auth.ts](backend/middleware/require-auth.ts))
- Role-based authorization: Admin, Check In, Self-Service, and Public ([backend/middleware/require-admin.ts](backend/middleware/require-admin.ts)); **Admin extends Check In** (same field-day APIs plus admin-only routes); Admins work as Check In by default and switch Admin on from their own profile page
- Server-side caching with tier-informed per-entity TTLs and targeted per-repository invalidation
- Hosted on Azure App Service (production + `preview` deployment slot) with an Azure Logic App for scheduled Eventbrite sync

### Pages

All pages are Vue 3 SPA routes defined in [frontend/src/router/index.ts](frontend/src/router/index.ts).

- Dashboard with FY stats, next session card, personalised calendar ([HomePage.vue](frontend/src/pages/HomePage.vue))
- Tools page (`/tools`, UI label **Tools**; `/admin` redirects) with Eventbrite sync buttons, exports, backup export, site shortcuts ([AdminPage.vue](frontend/src/pages/AdminPage.vue))
- Groups listing with FY filter ([GroupListPage.vue](frontend/src/pages/GroupListPage.vue))
- Projects listing with cascading Status (multi-select: cross statuses out), FY and tag filters; FY *Show all trails* (the default) groups the projects by trail with a *No matches* card for each empty trail; the *Projects by location* CSV of what's shown, for everyone; Admin *Bulk actions*: select projects (and trails) to set their status or narrow the CSV ([ProjectListPage.vue](frontend/src/pages/ProjectListPage.vue))
- Group detail with FY stats, FY bar chart, regulars, sessions, edit/create/delete ([GroupDetailPage.vue](frontend/src/pages/GroupDetailPage.vue))
- Project detail with all-FY session/hour totals, metadata tags, session carousel, documents, the groups that worked on it, linked sessions ([ProjectDetailPage.vue](frontend/src/pages/ProjectDetailPage.vue))
- Sessions listing with FY filter, calendar view, text search, cascading filters, bulk tagging, CSV download ([SessionListPage.vue](frontend/src/pages/SessionListPage.vue))
- Session detail with entries, check-in, set hours, move group, tags, photo gallery ([SessionDetailPage.vue](frontend/src/pages/SessionDetailPage.vue))
- Profiles listing with FY filter, sort, group filter, search, advanced filters (including warnings filter), bulk records, CSV download ([ProfileListPage.vue](frontend/src/pages/ProfileListPage.vue))
- Profile detail with FY stats, FY bar chart, group hours, entries, records ([ProfileDetailPage.vue](frontend/src/pages/ProfileDetailPage.vue))
- Entries page (admin-only): all entries with notes/adult filters, checkbox selection, edit modal ([EntriesPage.vue](frontend/src/pages/EntriesPage.vue))
- [Records](docs/features/records.md) is the design reference for item identity, State changes, date rules and the SharePoint-only Decisions audit. Read it before changing a Record writer or using an older issue as a requirement. The [Records page](frontend/src/pages/RecordsPage.vue) supports filters, selection, editing and CSV download for Admins.
- Unified sign-in page: verification code (self-service) + Microsoft (trusted) ([LoginPage.vue](frontend/src/pages/LoginPage.vue))
- Volunteer media upload page ([UploadPage.vue](frontend/src/pages/UploadPage.vue))
- Consent collection page at `/profiles/:slug/consent` ([ConsentPage.vue](frontend/src/pages/ConsentPage.vue))
- Email templates at `/templates` (Check In and Admin): list filtered by context, and each template's page with its Subject, HTML and Text as a preview from made-up data, as source, or *Help* (its variables and Handlebars); Admin adds, edits and deletes them, the Subject, HTML and Text on that page with one Save ([TemplateListPage.vue](frontend/src/pages/TemplateListPage.vue), [TemplateDetailPage.vue](frontend/src/pages/TemplateDetailPage.vue))
- Governance docs page at `/docs` — public; reads SharePoint `Docs/` folder; PDFs via tracker proxy ([DocsPage.vue](frontend/src/pages/DocsPage.vue))

---

## Data Model

The application uses 11 SharePoint lists on the Tracker site (`/sites/tracker`). Full schema: [docs/sharepoint-schema.md](docs/sharepoint-schema.md).

### Lists

The code finds each list by its address on the site, set in `SHAREPOINT_ADDRESSES` in `backend/config.ts`, and looks up the IDs when it starts (`backend/services/sharepoint-ids.ts`). Addresses can't be edited in SharePoint; titles can.

| List | Address | Purpose |
|------|---------|---------|
| Groups | `Lists/Groups` | Volunteer crews |
| Projects | `Lists/Projects` | Cross-group funded work / trails |
| Sessions | `Lists/Sessions` | Events/sessions |
| Entries | `Lists/Entries` | Volunteer↔session junction |
| Profiles | `Lists/Profiles` | Volunteer profiles |
| Regulars | `Lists/Regulars` | Profile↔group regulars |
| Records | `Lists/Records` | Consents/governance |
| States | `Lists/States` | Record Type and State name with display and icon configuration |
| Decisions | `Lists/Decisions` | Append-only audit of decisions for inspection in SharePoint |
| Logins | `Lists/Logins` | Session token hashes |
| Templates | `Lists/Templates` | Email templates (Handlebars), edited in SharePoint |

Libraries: `Media` (session photos and videos) and `Shared Documents` (the Documents library).

### Entity Relationships

```
Groups 1:N Sessions
Sessions 1:N Entries N:1 Profiles
Groups N:N Regulars N:N Profiles
Profiles 1:N Records
```

### Key Naming

- **Entry**: preferred term. Starts as a registration (before session), becomes an attendance record after check-in. Avoid "registration" or "attendee".
- **Profile.Email**: comma-separated list — first is primary; all used for OAuth matching and Eventbrite sync.

### Membership Rules

Follow the [Charity Membership specification](docs/features/records.md#charity-membership). Apply records the volunteer’s application. Admit establishes a membership period. End records cessation. Hours alone cannot change membership.

- **MEMBER badge** belongs on Profiles only. Determine membership from the effective periods. Keep Sessions and Entries free of membership badges.
- **[Session and Entry indicators](docs/features/records.md#session-and-entry-indicators)** show No Photo, No Consent, First Aid and DofE from Records. Check benefits on the Profile.
- **Hours bands**: the boundaries are always 0, 15 and 30, and each band includes its lower boundary (15h is 15h+, 30h is 30h+): 0h, more than 0 and under 15h, 15h up to under 30h, 30h+. Bands can be combined (e.g. 15h+). Defined once in [types/hours.ts](types/hours.ts) (`HOURS_FILTERS`, `hoursInView`); never write `> 15` or `> 30`.

---

## Key Workflows

1. **Create Groups**: set up volunteer crews/groups
2. **Schedule Sessions**: create events/sessions for each group with dates
3. **Volunteer Registration**: create Entries linking volunteers (Profiles) to Sessions
4. **Check-in**: mark Entries as Checked when volunteers show up
5. **Hours Tracking**: record hours at session level and individual entry level
6. **Regular Tracking**: assign core volunteers as Regulars for specific crews

---

## External Integrations

### Eventbrite

- Groups have `EventbriteSeriesID` for linking to Eventbrite recurring series
- Sessions have `EventbriteEventID` for linking to specific events
- Profiles use `MatchName` field (lowercase name) for Eventbrite matching
- Sync endpoints ([backend/routes/eventbrite.ts](backend/routes/eventbrite.ts)):
  - `POST /api/eventbrite/nightly-update` — full nightly run
  - `POST /api/eventbrite/sync-sessions` — matches events to groups by SeriesID, creates missing sessions
  - `POST /api/eventbrite/sync-attendees` — matches Profiles, creates Entries and processes consent per booking. Only Eventbrite checks Decisions for duplicate audit entries.

### Scheduled Sync

- **Azure Logic App** calls `POST /api/eventbrite/nightly-update` daily at 05:30 UTC
- Auth: `X-Api-Key` header; setting: `TRACKER_JOBS_API_KEY`

### SharePoint

- All data in SharePoint Online lists via Microsoft Graph API
- Field name constants in `backend/services/field-names.ts` — use these, not hardcoded strings
- `safeParseLookupId()` from `data-layer.ts` for lookup ID comparisons

---

## Development Guidelines

### Frontend Architecture

Read [docs/app-dev-guidelines.md](docs/app-dev-guidelines.md) before designing a new Vue feature — layering model, component boundaries, modals as stateless forms, capabilities over roles, and the stats computation pattern.

### Stats Pattern

All data computation is server-side in the stats pipeline (ProfileStats → SessionStats). The backend parses JSON once via `parseSessionStats()`. The frontend helper `sessionDisplayStats(stats, regularsCount?, limits?)` in `frontend/src/utils/sessionStats.ts` does all lightweight derived maths. Components call it once and render `display.*` — never do stats arithmetic in a component or template.

### Comments and Documentation Philosophy

- **Readable code over comments**: use clear naming so the code explains itself
- **Comments explain why, not what**: use comments for hidden constraints, SharePoint quirks, workarounds
- **Comments as a tech debt flag**: if you need a comment to explain what code does, consider whether the code could be clearer

### Vue Frontend: Auth Context Pattern

- **`useViewer()`** is the single UI-facing composable for auth/role state. Pages and components must import only from `useViewer` — never directly from `useAuth` or `useRole` (ESLint enforces this).
- **`RoleContext`** interface — plain snapshot for passing auth context into components as a prop.
- **Pages**: `const profile = useViewer()` → use `profile.isAdmin` in template; pass `:profile="profile.context"` to child components.
- **Components**: accept `profile?: RoleContext` as a prop — never call `useViewer()` inside a component.
- **`hasCheckInAccess`** = Admin or Check-In (check-in tier: session/volunteer operations UI). Prefer this over vague “operational” wording.

### Vue Frontend: Page and Store Pattern

- **Pages own stores and profile**: pages call stores, call `useViewer()`, and wire both together. Components receive data as props only.
- **`SessionDetailResponse` flows through the store as-is**: no mapping layer. Components get all server-computed fields directly.
- **`SessionResponse` is mapped**: sessions listing store maps `SessionResponse` → `Session` in `mapSession()`. Only place that translation happens.
- **Server-computed enrichment**: `isBookable`, `financialYear`, `regularsCount`, `deriveLimits` computed server-side in the route handler — not re-derived on the client.
- **Session capacity limits**: stored in the `Limits` field as JSON (e.g. `{"new":4,"total":20}`). `deriveLimits()` in `data-layer.ts` fills missing limits. Limits are config — never stored in Stats.

### Vue Frontend: List Filters

- **Filters cascade.** On every list page with filters (Sessions, Profiles, Projects, …), each filter offers only the options left by the other filters, and resets to *All* when its choice disappears. Choices are kept in the address (`?fy=`, `?tag=`…) so a filtered view can be shared.

### Vue Frontend: Dropdowns

- **Native `<select>` by default** (`ModalFormSelect` in modals, `FyFilter`…): the browser draws it above everything, fits it to the screen and gives phones their own picker.
- **A custom dropdown uses `useDropdownPanel`** (`frontend/src/composables/useDropdownPanel.ts`), as `TermPicker` and `ProfilePicker` do: the list is drawn on the page body (`<Teleport to="body">`) so a modal can't clip it, placed below its box or above when there isn't room, fitted to the visible screen, and closed on a click outside, Escape or another dropdown opening. Behaviour added for one custom dropdown goes there, so every one gets it.

### Vue Frontend: Unsaved changes

- A page where something is edited in place (not in a modal) warns before it's left with unsaved edits: call `useUnsavedChanges(changed)` (`frontend/src/composables/useUnsavedChanges.ts`), which uses the browser's own confirm and *Leave site?* dialogs. First used by the template page.
- **Editing on a page is the exception, not the pattern.** Edits normally happen in a modal; the template page edits its source on the page only because the preview and source need the space. Such a page stops other actions (e.g. *Edit*, and *Delete* inside it) while edits are unsaved: `confirmDiscard(changed)` asks to discard them first, rather than each action trying to keep them. A focused editing mode may replace this (#311).

### Vue Frontend: URL / Path Conventions

- **Path builders live in `frontend/src/router/index.ts`** — single source of truth for URL structure.
- Export a named function for each entity, e.g. `sessionPath(groupKey, date)`. Never construct entity URLs inline in components or stores.

### Vue Frontend: Component CSS

- Scoped styles (`<style scoped>`) belong in the component that owns them. Promote to `frontend/src/styles/` only when shared across two or more components.
- `main.css` holds design tokens and global base styles only.

### Vue Frontend: Responsive Strategy

- Three breakpoints in `@theme` in `main.css`: `--breakpoint-sm: 30em`, `--breakpoint-md: 48em`, `--breakpoint-lg: 64em`
- **`em` not `px` or `rem`** in media queries.
- **CSS**: write the literal `em` value — e.g. `@media (width < 48em)`. Tailwind's `theme()` cannot be used in scoped component styles.
- **JS breakpoint checks**: use `belowBreakpointMd()` from `frontend/src/utils/breakpoints.ts`.

### Dates

- **A calendar date is a UK date.** For today, or a year ago (the start of the rolling 12 months), use `ukToday()` and `ukYearAgo()` from [types/uk-date.ts](types/uk-date.ts), on the server and in the browser. Never `new Date().toISOString().slice(0, 10)`: that's the UTC date, which is yesterday between midnight and 1am UK time in summer. `toISOString()` is right only for timestamps (e.g. when an entry was cancelled).

### Code Style

- TypeScript for services, types, and routes; CommonJS for `app.js` and `server.js`
- Lowercase-hyphen naming for files (e.g. `data-layer.ts`, `test-auth.js`)
- Keep code simple and maintainable; follow existing patterns

### Clean code and maintainability

This codebase is maintained by a small team (often volunteers). **Prefer linear, single paths** over “clever” optimisations that duplicate logic.

**The code is the primary guard for volunteer data.** The app holds a key that can read and write the tracker's lists (self-service and scheduled jobs need it), so what protects volunteer data is code that is simple enough to review properly: every route checks who is asking and what they may see, and every change is reviewed before it reaches the preview or production. Permissions limit what the key can reach beyond that (one SharePoint site, one mailbox).

- **One source of truth**: If aggregates are stored (e.g. session `Stats` JSON), compute them in the existing stats pipeline (`calculateSessionStats` → `computeAndSaveSessionStats` / bulk refresh). **Do not** recompute the same numbers again in a route handler for some roles only — that doubles behaviour to test and risks drift between public and trusted views.
- **Same behaviour for every login** where possible: API consumers should see the same rules; differences should be driven by **data the caller is allowed to see** (e.g. no entry list for public), not by a second formula.
- **Kinds of things are defined once, in code**: where the app has a fixed set of kinds (e.g. email template contexts in `types/email-template.ts`), one table defines them and what each means, keyed by the SharePoint choice values. Code asks a kind's properties, never its name.
- **Tests follow the pipeline**: Favour unit tests on shared functions (e.g. `data-layer.ts`) over branching integration tests per route.

For a concise, language-agnostic checklist (naming, SRP, DRY, KISS, comments, YAGNI, etc.), see [Clean code cheat sheet](https://gist.github.com/wojteklu/73c6914cc446146b8b533c0988cf8d29) — general reference only; **project-specific rules in this file take precedence** when they differ.

### Caching Architecture

Five independent caches:

| Cache | Where | What | TTL | Invalidation |
|---|---|---|---|---|
| **NodeCache** (`sharePointClient.cache`) | `sharepoint-client.ts` | SharePoint list data | varies | Targeted per-repository write |
| **Column schema cache** | `sharepoint-client.ts` | SharePoint column definitions | 1 hr | Manual admin clear |
| **Taxonomy tree cache** (`treeCache`) | `taxonomy-client.ts` | Term Store hierarchy | 1 hr | Manual admin clear |
| **Cover image cache** (`coverCache`) | `services/cover-cache.ts` | Session cover image bytes | 1 hr | Bust on `coverMediaId` change |
| **File proxy caches** | `media-cache.ts`, `project-docs-cache.ts`, `governance-docs-cache.ts`, governance tree | Proxied media/doc bytes + governance folder tree | 6 hr | Upload/delete; admin cache clear |

**NodeCache per-entity TTLs:**

| Entity | TTL | Rationale |
|---|---|---|
| `groups`, `sessions`, `profiles`, `regulars` | 6 hr | Warmed nightly; covers check-in window |
| `entries` | 5 min | Check-in tier — live writes on the day |
| `records`, stats, slug/item keys | 24 hr | Targeted invalidation handles writes |
| `fileProxy` (media folders, project/governance doc folders) | 6 hr | Shared with file proxy byte caches; admin cache clear |

Targeted invalidation: each repository write evicts only its own key(s). Entry writes also clear `sessions_FY*` keys. **Admin cache clear** (`POST /api/cache/clear`) flushes NodeCache, column schema, taxonomy tree, cover images, and project doc bytes.

### Calculated Fields Over Stored Fields

Always calculate derived values (hours totals, counts) from source entries at query time. The app is the source of truth — no Power Automate flows update fields. NodeCache keeps this performant.

**Exception — Pre-computed Stats fields**: The Sessions list has a `Stats` JSON field for performance (avoids fetching ~5,000 entries on listing page load). Kept fresh by `computeAndSaveSessionStats()` after every entry/record/media write and a nightly bulk refresh. Only computed aggregates belong in Stats — editable config fields (e.g. `Limits`) must never be stored there. Session detail responses use this persisted `Stats` for the `stats` payload for **all** roles (public and authenticated); do not overlay alternate totals in `backend/routes/sessions.ts` — fix drift by refreshing stored stats instead.

The Profiles list also has a `Stats` JSON field storing `hoursByFY`, `sessionsByFY`, `isMember`, `cardStatus`, `regularGroupIds`, `repeatGroupIds`, `sessionIds`, `linkedProfileIds`, `isFirstAider`, and `warnings`. The `warnings` array holds human-readable flag strings (e.g. `"Possible Duplicate"`, `"Child No Adult"`) computed during stats refresh. The warnings filter on the volunteers listing reads from this stored value. Adding a new warning type means adding a detection pass in `runProfileStatsRefresh()` and `computeAndSaveProfileStats()` in `backend/services/profile-stats.ts`; removing one requires only deleting the detection — it disappears from all profiles on the next refresh.

### Data Validation

- Sessions require a Date field
- Entries default Count to 1, Checked to false

### Permissions / Authorization

**Permissions table:** [`types/permissions.ts`](types/permissions.ts) says which roles have each permission. New code asks `can(...)` (`useViewer().can`, route `meta.permission`, `requirePermission` on the server), never "is this an Admin?"; older checks move over as each page is touched (#293).

- Four app permission levels (+ Microsoft auth rules): **Admin** (`TRACKER_ADMIN_USERS` + Profile `User` — full system), **Check In** (Profile `User` only — field-day ops), **Self-Service** (Profile `Email` / verification code — own data), **Public** (unauthenticated).
- Capability stack (additive): **Public** ⊆ **Check In tier** ⊆ **Admin tier** (`admin = public + check-in + admin-only`). UI should be additive (admin sees check-in surface plus extra controls), not unrelated “modes”.
- **"Trusted"** (Microsoft-linked) = Admin ∪ Check In. Self-Service is not trusted for other volunteers’ PII.
- **Microsoft sign-in**: requires a Profiles list **`User`** value matching the signed-in work email. If not linked, sign-in is **rejected** (session cleared, `/login?reason=dtv-not-authorised`) — not the same as choosing public browsing. **Admin** still needs **`TRACKER_ADMIN_USERS`** in addition to **`User`**.
- Backend: `requireAuth` gates all API routes; `requireAdmin` enforces role rules; handlers enforce ownership for self-service.
- Frontend: CSS classes control visibility — `.admin-only`, `.checkin-only`, `.trusted-only`, `.auth-only`, `.unauth-only`, `.selfservice-only`.
- All login redirects go to `/login` — never `/auth/login`.
- Full reference: [docs/permissions.md](docs/permissions.md)

### Error Handling

**Surface problems, don't hide them.** A fallback that keeps things running also hides the fault, and a hidden fault grows. Fail early, loudly, and as close to the cause as possible.

- **Best: fail the deploy** — CI build, tests and the *Check required settings exist* step stop a bad release with a red failed deploy, and the running app is left in place.
- **Next: tell the person, plainly** — when a problem is only found while running, show it: what went wrong, and to contact the tracker admin, with the error to pass on. Never a crash, a blank page, or carrying on as if nothing happened. If settings are missing at start-up, `app.js` serves a page saying so instead of starting the tracker.
- **No fallbacks for configuration** — a setting is required or it isn't a setting. No default values, no "not configured" branches, no feature quietly switched off. Fixed values live in `backend/config.ts`.
- **Propagate errors by default** — do not catch exceptions in service methods and return empty results.
- **No silent empty returns** — `[]` or `null` from a catch is only acceptable for a specific, expected case (e.g. a 404 for a folder that doesn't exist yet), never for every error.
- **API endpoints must return non-2xx on failure** — never `{ success: true, data: [] }` on error.
- **Frontend fetch handlers must log on failure** — at minimum `console.error`; for user-facing features call `showError()`.
- **No UI fallbacks for required data** — if required fields are missing, surface the issue early (dev/test) instead of silently substituting alternate text.

### Security Considerations

- Validate all user input before SharePoint API calls
- Prevent XSS when displaying user-generated content
- Use parameterized queries for SharePoint REST API
- Never commit secrets or credentials to git

---

## File Structure

```
dtv-tracker-app/
├── app.js                          # Entry point: checks settings, then starts server.js (or the setup problem page)
├── server.js                       # Express server (CommonJS); Vite middleware in dev, serves frontend/dist in prod
├── AGENTS.md                       # This file
├── CLAUDE.md                       # Claude Code-specific notes
├── .github/workflows/
│   ├── main_dtvtrackerapp.yml      # Push to main → production
│   └── pr-preview.yml              # task/** → build+test; PR into main → preview slot
├── backend/
│   ├── routes/                     # API routes by domain; api.ts mounts them; auth/ (dtv.ts, verify.ts)
│   ├── services/                   # Graph client, data layer, stats, Eventbrite, email, caches (+ colocated *.test.ts)
│   │   └── repositories/           # CRUD per SharePoint list
│   ├── middleware/                 # auth.ts, require-auth.ts, require-admin.ts, public-api-get-paths.ts
│   ├── shared/                     # Shared constants (brand)
│   └── scripts/                    # One-off maintenance scripts
├── types/                          # api-responses.ts (HTTP contract), domain + SharePoint types; code shared with the frontend (permissions.ts, uk-date.ts)
├── frontend/                       # Vue 3 + Vite SPA
│   └── src/
│       ├── router/index.ts         # Route definitions + path builder functions
│       ├── composables/            # useViewer (single UI auth composable), useAuth (internal), …
│       ├── stores/                 # Pinia stores + colocated *.test.ts
│       ├── pages/                  # Page components
│       ├── components/             # Shared components
│       ├── layouts/                # DefaultLayout.vue
│       ├── styles/                 # main.css (tokens) + shared styles
│       ├── types/                  # Frontend domain types
│       └── utils/                  # sessionStats, breakpoints, labelIcons, …
├── public/                         # Static assets at fixed URLs (icons)
├── templates/email/                # base.hbs: the layout around every email (templates are in the Templates list)
├── tests/                          # Live integration tests (test:live)
└── docs/                           # Reference documentation (features/, testing/, design/, …)
```

---

## Running the Application

```bash
npm install
cd frontend && npm install && cd ..
npm run build       # Compile TypeScript
npm run dev         # Express + Vite HMR at http://localhost:3000
```

Requires Node.js 24 (see `.nvmrc`). Setup and troubleshooting: [docs/local-development.md](docs/local-development.md); all settings: [docs/configuration.md](docs/configuration.md).

Frontend build (for production):
```bash
npm run frontend:build   # → frontend/dist/
```

---

## Features

Feature inventory is split by area — read the relevant doc before working in that area:

| Doc | Area |
|-----|------|
| [docs/features/auth.md](docs/features/auth.md) | Auth flows, roles, consent |
| [docs/features/frontend.md](docs/features/frontend.md) | Vue pages, calendar, taxonomy word cloud, PWA |
| [docs/features/backend.md](docs/features/backend.md) | API, CRUD, Eventbrite sync, caching, email, backup |
| [docs/features/media.md](docs/features/media.md) | Photo/video upload, gallery, cover photo |
| [docs/features/tagging.md](docs/features/tagging.md) | Three-tier taxonomy design (people tags, session terms, photo metadata) |

## Testing

| Doc | Purpose |
|-----|---------|
| [docs/testing/test-strategy.md](docs/testing/test-strategy.md) | Testing approach and layers |
| [docs/testing/full-regression.md](docs/testing/full-regression.md) | Manual test checklist before release |

**Running tests:**
- `npx vitest run` — backend unit tests (`backend/**/*.test.ts`, no live calls)
- `cd frontend && npx vitest run` — frontend unit tests (stores, composables, utils; no live calls)
- `npm run test:all` — both of the above
- `npm run test:live` — live integration tests against SharePoint (needs `.env`; run `npm run build` first)

CI runs the backend and frontend unit tests on every task-branch push and pull request.

---

## Important Notes

- Financial year runs April 1 to March 31
- All configuration is in `backend/config.ts`. Only secrets and values that differ between environments are settings (eight, named `TRACKER_{WHO}_{WHAT}`); see [docs/configuration.md](docs/configuration.md). Production and each slot keep their own copy of the settings.
- Tracker reads tags with `TermStore.Read.All` through the configured site's Graph v1.0 endpoint. Share the production term group with each restored Preview site as described in [SharePoint setup](docs/sharepoint-setup.md).
- The `Code` field on the Entries list is no longer used (legacy — do not read or write)

## Known Constraints

- SharePoint API rate limits may apply
- Graph API `orderby` on Sessions list returns 400 — sorting done in Node.js
- Single line of text fields have 255 character max length
- Lookup fields require the related list item to exist first

---

## Code Review

Before reviewing code, read [docs/app-dev-guidelines.md](docs/app-dev-guidelines.md).

Use that file as the primary reference for:
- component architecture
- modal ownership and error handling
- Vue data-down, events-up patterns
- capability and permission handling
- UI consistency and accessibility expectations

When reviewing pull requests:
- flag deviations from those documented patterns
- prioritise correctness, permission safety, and regression risks
- prefer repo conventions over generic framework advice
- **Admin-set SharePoint configuration is trusted.** Choices, term sets and list options are set by an admin in SharePoint. Don't add guards or raise review findings for unlikely values in them, such as commas, reserved words or clashes with the app's own placeholders. Guard what users and API callers send.
