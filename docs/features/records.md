# Records, States and Decisions

**Agreed design.** Start here when changing Tracker or interpreting its SharePoint data. A Record represents one item belonging to one Profile. An item can change State several times while keeping its SharePoint ID. A new certificate, pass or award is a new item.

The charity must be able to read the facts in SharePoint and reproduce the ordinary Tracker views from Records and States. This document defines the intended behaviour. A difference in a particular writer, an older issue or an implementation checklist does not change that design.

## Three different questions

| Question | Where the answer belongs |
| --- | --- |
| Which item does this volunteer hold, and what is its current State? | **Records** holds one row per item. The ID stays with it for its lifetime. |
| What does this State mean for this Type? | **States** defines the Type, State name, display wording, style and entry icon rule. Many Records can use the same State. |
| What decisions led to this result? | **Decisions** is the proposed audit history linked to a Record. Implementation is deferred. |

A certificate that expires on 31 March still has the saved State **Valid** on 1 April. Tracker displays **Expired** because the date has passed. No one made a new decision overnight.

## When to add or edit

| Record Type | Keep the same Record | Add a Record |
| --- | --- | --- |
| Privacy Consent, Photo Consent, Newsletter Consent, Facebook Group | Record the current answer for that Profile and Type. A change of answer updates that item. | First item for that Type. See [consent](#consent) for unresolved cases. |
| Charity Membership | Invitation, response and removal within one membership period | A new period, including a fresh invitation after removal |
| First Aid Certificate | Correct the qualification or dates on this certificate | A different or renewed certificate |
| Discount Card, Parking Permit | Invitation, acceptance and issue for one cycle | The next card or permit, even if the previous one is still valid |
| Bike Park Wales | Offer, response and redemption of this pass | Another pass |
| DofE | Request, approval, completion and assessor report for this award | Another award, for example Silver after Bronze |

**Add** creates an item. **Edit** saves the selected item in place. A correction fixes the saved facts. A State change records what happened to that item. Both retain its ID. Staff can choose any State configured for the Type, including when entering an outcome directly. There is no required sequence or Previous field. Confirm a State change before saving. Cancel leaves the item untouched.

## How to read a row

- **Profile** identifies the volunteer. **State** points to a States row. Follow that lookup for the Type and the saved action name, such as Accept or Submit.
- **Date** is when the saved State took effect. Offer today for a new action and allow an override. Show the saved date for a correction. SharePoint Created and Modified describe data entry.
- **Start** and **End** describe the item's applicable period, where relevant. End is the last valid day. When both are known, Start must be on or before End. Expiry belongs in End.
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
| Profile chip, Profile filter or Tools summary | Use the latest item for that Profile and Type by Date, breaking same-day ties by higher ID. An undated item sorts earliest. Keep earlier items available. |
| Records list and its CSV | Show individual items. Download the visible selection in list order with Name, Email, Type, State, Date, Start, End, Subtype and Notes. The Tools summary keeps one result per Profile and Type. |
| State with one display label | Show the configured label and Date. Keep the saved action name in the selector. |
| State with an expiry display | Use the beforeEnd label and style through End, then afterEnd. Show End. When End is missing, use Date for display. Compare UK calendar dates. |
| Membership and consent icons | Use current standing even when viewing an earlier session. Show Member only for current membership Accept. Warn when Privacy or Photo consent is missing or declined. Keep missing and declined media consent distinguishable. |
| First Aid, Discount Card and DofE period icons | Check all relevant items in the configured State on the session date. Include both boundary days. An unknown Start imposes no lower bound. A pending renewal must not hide a still-valid item. |

See [worked examples](records/examples.md) for renewals, date boundaries and changes of answer.

## Consent

Privacy and Photo are separate answers, even when collected together. Tracker requires Privacy acceptance on its consent form. Newsletter and Facebook Group are separate choices. The configured Privacy and Photo States are **Accept** and **Decline**. There is no separate Withdraw State in that configuration.

The design keeps one current answer per Profile and consent Type. The consent configuration uses Date for the answer and defines no Start or End dates. A genuine new decision and a correction have different meanings for audit. Re-reading a booking supplies no new evidence that the volunteer reconfirmed. Eventbrite supplies the attendee or booking reference, signup date when available and answers actually given. Tracker decides how those facts affect the current answer.

**Still open** — how to handle revised wording requiring fresh consent, a change of the email associated with consent, withdrawal and later re-consent, and older or repeated answers from different sources. In particular, the design does not settle when to start a separate consent period, which email to retain, or whether an unchanged confirmation refreshes Date. A change to a Profile email alone is no evidence of fresh consent. Do not infer an agreed withdrawal date rule from certificate expiry rules.

## Decisions and audit

The proposed audit entry links to the Record and captures the State, decision date and applicable notes. The design distinguishes an actual decision from correcting a mistake. Whether to copy Start and End into the audit entry is open.

If implemented, the shared save path should keep a successfully saved Record usable when an audit write fails and make the missing entry identifiable for retry. A retry must not repeat the Record change. Forms, chips, icons, exports and homepage summaries must work from Records and States alone. Until audit is implemented, those two lists alone cannot reconstruct every previous answer or date.
