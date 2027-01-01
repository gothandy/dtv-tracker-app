# Records, States and Decisions

**Agreed design.** Start here when changing Tracker or interpreting its SharePoint data. A Record represents one item belonging to one Profile. An item can change State several times while keeping its SharePoint ID. A new certificate, pass or award is a new item.

**The Record is the source of truth for the item. Decisions is for audit only.** Tracker reads the facts from the Record and interprets its State using States. It never derives information from Decisions, even if the audit trail is missing, incomplete or inconsistent with the Record.

## Three different questions

| Question | Where the answer belongs |
| --- | --- |
| Which item does this volunteer hold, and what is its current State? | **Records** holds one row per item. The ID stays with it for its lifetime. |
| What does this State mean for this Type? | **States** defines the Type, State name, display wording, style and entry icon rule. Many Records can use the same State. |
| What was recorded at the time? | **Decisions** holds an append-only audit trail in SharePoint. Each entry links to one Record. |

A certificate that expires on 31 March still has the saved State **Valid** on 1 April. Tracker displays **Expired** because the date has passed. No one made a new decision overnight.

## When to add or edit

| Record Type | Keep the same Record | Add a Record |
| --- | --- | --- |
| Privacy Consent, Photo Consent | [Refresh or close the agreement](#consent) for the same email and terms | First acceptance, acceptance after closure or acceptance with a different email or terms version |
| Newsletter Consent, Facebook Group | Record the current answer for that Profile and Type | First item for that Type |
| Charity Membership | Invitation, response and removal within one membership period | A new period, including a fresh invitation after removal |
| First Aid Certificate | Correct the qualification or dates on this certificate | A different or renewed certificate |
| Discount Card, Parking Permit | Invitation, acceptance and issue for one cycle | The next card or permit, even if the previous one is still valid |
| Bike Park Wales | Offer, response and redemption of this pass | Another pass |
| DofE | Request, approval, completion and assessor report for this award | Another award, for example Silver after Bronze |

**Add** creates an item. **Edit** saves the selected item in place. A correction fixes the saved facts. A State change records what happened to that item. Both retain its ID. Staff can choose any State configured for the Type, including when entering an outcome directly. There is no required sequence or Previous field. Confirm a State change before saving. Cancel leaves the item untouched.

## How to read a row

- **Profile** identifies the volunteer. **State** points to a States row. Follow that lookup for the Type and the saved action name, such as Accept or Submit.
- **Date** always records when the decision establishing or reconfirming the current State was taken. Offer today for a new action and allow an override. Show the saved date for a correction. SharePoint Created and Modified describe data entry.
- **Start** and **End** describe the item's applicable period. Where both are known, Start must be on or before End. For expiry-based items, End is the last valid day. For consent, End records withdrawal, and the current State determines permission.
- **Subtype** holds a classification such as a certificate name or DofE level. A free-text field can suggest values already used for that Type. DofE offers Bronze, Silver and Gold.
- **Notes** holds details specific to this item, such as a vehicle registration, pass reference or eDofE ID. Labels can vary by Type.

The [SharePoint schema](../sharepoint-schema.md#6-records-list) defines storage. The [Record Type files](../../config/record-types/) define form overrides such as labels, required dates, defaults and choices. The default Notes control accepts plain text and line breaks. The [State definitions](records/states.json) document the agreed configuration. Tracker reads the site's States list at runtime. Match definitions by RecordType and Name. SharePoint lookup IDs belong to their own site.

## State configuration

Each State appears once in the selector. Preselect it if it is the only option. Save the action name through the lookup, for example **Approve**, and use the configured wording on chips. The options for a Type do not depend on the item's previous State.

- `display.stateDate` supplies the label and style for a State that displays Date.
- `display.beforeEnd` and `display.afterEnd` are two presentations of a single State. Store both on the same States row. Types using these variants expose Start and End and require End in every State.
- `entryIcon` belongs to the State. Its logic is `Current` for current membership, `Missing` for consent warnings or `Between` for an applicable period. If there is no rule, the State contributes no icon.
- The display styles are Active, Info and Warn. With no style set, use the default appearance.

## What to display

| View | Rule |
| --- | --- |
| Profile chip, Profile filter or Tools summary | Use the latest item for that Profile and Type by Date, comparing full timestamps and breaking exact ties by higher ID. An undated item sorts earliest. Keep earlier items available. |
| Records list and its CSV | Show individual items. Download the visible selection in list order with Name, Email, Type, State, Date, Start, End, Subtype and Notes. The Tools summary keeps one result per Profile and Type. |
| State with one display label | Show the configured label and Date. Keep the saved action name in the selector. |
| State with an expiry display | Use the beforeEnd label and style through End, then afterEnd. Show End. When End is missing, use Date for display. Compare UK calendar dates. |
| Membership and consent icons | Use current standing even when viewing an earlier session. Show Member only for current membership Accept. Warn when Privacy or Photo consent is missing or declined. Keep missing and declined media consent distinguishable. |
| First Aid, Discount Card and DofE period icons | Check all relevant items in the configured State on the session date. Include both boundary days. An unknown Start imposes no lower bound. A pending renewal must not hide a still-valid item. |

See [worked examples](records/examples.md) for renewals, date boundaries and changes of answer.

## Consent

**One Record represents a continuous agreement for one Profile, consent Type, email address and version of the terms.** Privacy and Photo are separate answers even on the same form. Tracker requires Privacy acceptance on its consent form. These period rules apply to Privacy and Photo. Newsletter and Facebook Group remain separate choices.

### Accept, refresh and close

| What happened | Record | Decision |
| --- | --- | --- |
| First acceptance | Create an Accept Record. Set Start and Date to the acceptance date. Leave End blank. | Accept |
| Fresh acceptance with the same email and terms while open | Keep the ID. Update only Date to the confirmation date. Preserve Start, End, State, Subtype and Notes. | Accept, even if another confirmation already occurred that day |
| Withdrawal | Close the Record. Set State to Decline and set both Date and End to the withdrawal date. Preserve Start, Subtype and Notes. | Decline |
| Acceptance after closure | Create a new Accept Record with its own Start and Date. Keep the closed Record intact. | Accept on the new Record |
| Fresh acceptance using a different email or revised terms | Start a separate agreement. Preserve the previous agreement's evidence. | Accept on the new Record |
| The same submission is processed again | Leave every field unchanged. | None |

A closed agreement stays closed except for authorised corrections. A first decline has no acceptance date. Never invent a Start. For a missing answer, there is no decision to save. Use the configured **Decline** State for withdrawal. Withdrawal replaces Date on the Record. Staff investigating a complaint can inspect previous confirmations directly in SharePoint. Tracker determines permission from Records alone.

Changing a Profile email or publishing revised wording cannot by itself establish a new consent. A change of terms that requires fresh agreement needs an actual response. Do not label the previous agreement as withdrawn solely because a different agreement was accepted. Keep the earlier agreement intact. The latest Record for the Type determines current standing, even if an older Record for a different email remains open. Staff can review all agreements through View All.

### Terms and Email

| Form label | Record field | Meaning |
| --- | --- | --- |
| Terms | Subtype | Version of the wording accepted or declined. Start with the choice `v1.0`. Retain the wording for each version and keep earlier choices readable. |
| Email | Notes | The email used for that submission, displayed as a single line. Keep it with the agreement even when Profile addresses change. |

These are Record Type form overrides. State labels and icons remain in States. No extra Terms or Email columns are required. The Records CSV's Email column is the Profile email. The consent snapshot is in Notes.

For self-service, use the verified sign-in email. For staff collecting consent, use the selected Profile address and require a choice when there are several. For Eventbrite, use the address associated with the consent submission. If the evidence cannot distinguish the booking contact from the attendee, flag the ambiguity. Avoid guessing an address, version or date from current values.

### Eventbrite submissions

All Eventbrite bookings so far used v1.0. Keep that version attached to historic submissions if the wording changes later.

Run Sync Consent independently from Tools, or after Refresh Events and Fetch New Attendees in Run All and the nightly update. Fetch bookings again for today and future sessions. Use the existing Entry’s Profile when a single attendee ID matches in that session. If there is no Entry, use the same Profile matching and creation rules as Fetch New Attendees. Sync Consent never creates Entries. Count and skip conflicting links and submissions without usable contact or booking details. Process the combined submissions oldest first by booking timestamp, regardless of session date. Refreshing one session updates entries and checks configuration. It leaves consent to Sync Consent.

Apply the same consent rules as the Tracker form, independently for Privacy and Photo. Compare the original booking timestamp (`attendee.created`) with the current Record's Date. With no Record, create one. Otherwise process only a strictly later timestamp. Skip equal or older submissions, even when an answer differs. No extra Eventbrite reference is stored for consent. Entry matching still uses the attendee ID.

Use the attendee email and the submitted time. Skip submissions missing either piece of evidence. Never substitute the import time. Preserve the instant in Date and in the audit entry. Use UK calendar days for display and for Start and End. A second booking later the same day can reconfirm or withdraw consent. An exact timestamp tie cannot establish a newer decision. Historical imports do not reconstruct every past decision.

## Decisions and audit

**Tracker writes to Decisions for audit only.** Authorised staff inspect it directly in SharePoint. Tracker never reads it to reconstruct Records, select an item, validate a change, calculate consent or eligibility, populate a view or export, or decide whether to apply an import. The same Records and States must produce the same behaviour with an empty audit list.

Append one entry for a new Record, a reconfirmation, a change of State or a saved correction. Copy the resulting Record ID, State and Date. Never amend an earlier entry. A correction to Notes alone produces an entry with the same State and Date. The audit entry does not contain the Notes. SharePoint Created shows when the entry was written. Automatic expiry display changes and repeat processing of the same submission add nothing.

**Source** identifies where the change originated. Use `Tracker` for staff entries, corrections, Bulk Add and the Tracker consent form. Use `Eventbrite` for answers submitted through Eventbrite. Direct SharePoint entries may leave Source blank. Terms and Email stay on the linked agreement. See the [Decisions columns](../sharepoint-schema.md#6c-decisions-list).

The audit list does not store the action taken. Two consecutive entries for the same Record with the same State could reflect either a reconfirmation or a correction. An unchanged State alone is insufficient evidence of fresh consent.

If saving a Record succeeds and logging its Decision fails, retain the saved Record and surface the missing entry for targeted retry. Retrying must neither repeat the Record change nor duplicate the Decision. Historical entries require actual evidence. The existence of a Record alone cannot establish a full decision history.
