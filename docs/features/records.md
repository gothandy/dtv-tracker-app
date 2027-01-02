# Records, States and Decisions

**Agreed design.** Start here when changing Tracker or interpreting its SharePoint data. A Record represents one item belonging to one Profile. An item can change State several times while keeping its SharePoint ID. A new certificate, pass or award is a new item.

**The Record is the source of truth for the item. Decisions is for audit only.** Tracker reads the facts from the Record and interprets its State using States. Only the [Eventbrite importer](#eventbrite-submissions) checks Decisions, solely to avoid duplicating audit evidence. An incomplete audit cannot change current standing.

## Design principles

1. **Give each real item a stable identity.** Staff should be able to open a SharePoint row and understand what the volunteer holds. A change of answer or a new decision about the same item keeps the ID. A renewal that creates a different certificate gets its own ID. Copying a row for each answer would make staff search history to find the item.
2. **Keep the latest decision on the Record.** State and Date are authoritative. They are never rebuilt from Decisions. A failed audit write must not make a withdrawal disappear or change eligibility. A State lookup also identifies the Type, so there is only one place to maintain that relationship.
3. **Separate decisions from periods.** Date answers “When was this decided?” Start and End answer “When does this item apply?” Their meaning comes from the Type. Only use them for an actual period. The first and latest answers to a consent question are events in its history.
4. **Separate saved State from display.** Passing an expiry date changes what someone sees. It does not change what staff verified. No scheduled write or audit entry is needed.
5. **Record decisions, not every edit.** Staff can correct an eDofE ID without implying a new approval. Conversely, accepting the same terms again is a real decision even though the State name stays the same. The audit preserves that distinction.
6. **Describe outcomes without prescribing a workflow.** Staff may record a known outcome directly. Do not invent earlier decisions to fill a gap.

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
| Privacy Consent, Photo Consent | [Every answer](#consent) for that Profile, Type and terms version, including withdrawal and later reacceptance | First response for that Type or a response to a new terms version |
| Newsletter Consent, Facebook Group | Invitation and response for that Profile and Type | First item for that Type |
| Charity Membership | [Invitation, application, admission and any subsequent end of membership](#charity-membership) | A fresh application, including rejoining after membership ends |
| First Aid Certificate | Staff verification and corrections to that certificate | A different or renewed certificate |
| Discount Card, Parking Permit | Invitation, acceptance and issue for one cycle | The next card or permit, even if the previous one is still valid |
| Bike Park Wales | Offer, response and redemption of this pass | Another pass |
| DofE | Request, approval, completion and assessor report for this award | Another award, for example Silver after Bronze |

**Add** creates an item. **Edit** saves the selected item in place. A correction fixes the saved facts. A State change records what happened to that item. Both retain its ID. Staff can choose any State configured for the Type, including when entering an outcome directly. There is no required sequence or Previous field. Confirm a State change before saving. Cancel leaves the item untouched.

Use **Add** for a rejoining member. Changing an ended membership through **Edit** corrects the original item. Confirm the correction and check the decision date and admission date before saving.

## Charity Membership

**Purpose.** Answer “Who was a member on this date?” for charity governance, including general meetings. Keep the history of each membership period. Tracker records outcomes. It does not decide applications, conduct appeals, count votes or send constitutional notices.

### What the constitution says

See the [DTV CIO Constitution, last amended 4 July 2024](https://tracker.dtv.org.uk/docs/charity/constitution/dtv-cio-constitution.pdf). Clause numbers below refer to that document.

- **Eligibility and duty, 9(1)(a) and 9(3).** Membership is open to those interested in furthering the CIO’s purposes. Applying signifies agreement to join and acceptance of the duty to exercise membership powers in good faith in the way the member considers most likely to further those purposes. Individuals, corporate bodies and representatives of unincorporated organisations can qualify.
- **Admission, 9(1)(b).** Trustees may specify a reasonable application method. They may refuse an application if they believe refusal serves the CIO’s best interests. They must give the applicant reasons within **21 days of the refusal decision** and offer an appeal. Trustees must consider any appeal fairly and communicate the outcome. A decision confirming refusal is final. The clause specifies neither an invitation nor a mandatory trustee vote on every admission.
- **Transfer, 9(2).** Membership generally cannot pass to another person. The exception concerns replacing the representative of an unincorporated organisation and takes effect only once the CIO receives written notification. Combining duplicate Profiles for the same person must preserve their original membership Records.
- **Termination, 9(4)(a).** Membership ends on death, cessation of the relevant organisation, the member sending the trustees notice of resignation, failure to pay in full a sum owed to the CIO within six months of its due date, or removal by trustee resolution in the CIO’s best interests. Resignation does not require a removal vote.
- **Trustee removal, 9(4)(b).** Before deciding, trustees must explain the proposed removal to the member and allow **at least 21 clear days** for representations. At a duly constituted trustee meeting they must consider removal and any representations, allowing the member or their representative to present them in person if the member wishes. A proposal or notice leaves membership in force. Record End for this route only once the required resolution takes effect.
- **Voting and registers, 10(3)(c), 11(6)(a) and 23.** Each member has one vote at a general meeting. For an ordinary written resolution outside a meeting, use membership on the date the proposal was first circulated. Clause 23 requires compliance with the General Regulations on keeping and providing access to the combined register of members and charity trustees. A volunteer Profile report alone does not establish that the full register is covered.

### DTV practice and Tracker States

DTV’s stated practice is to invite volunteers who meet the current threshold of at least 15 volunteering hours a year. The form explains the member’s responsibilities. DTV normally checks applications against policy. Trustees may override the usual outcome either way, with exceptions referred for a trustee vote. The hours criterion, invitation and internal approval process are policy choices. The constitution contains no hours threshold. Low hours may prompt review but cannot by themselves establish refusal, lapse or removal.

| State | Display | Event to record |
| --- | --- | --- |
| Invite | Invited | DTV sent an invitation. |
| Decline | Declined | The volunteer declined the invitation. |
| Apply | Applied | The volunteer submitted the form agreeing to membership and its duties. Admission is pending. |
| Admit | Admitted | DTV confirmed admission. Set Start to the effective date of membership. |
| Refuse | Refused | Trustees refused the application. Handle reasons and appeals outside Tracker. If the appeal results in admission, record Admit on this item. |
| End | Ended | Membership ceased under clause 9(4). Preserve Start and record the effective cessation date in End. |

**Pending challenges.** Keep Refuse during an appeal. The applicant remains a non-member unless admitted. A proposed removal leaves the existing membership in force while the member makes representations. Record End only when membership actually ceases. Neither process needs an intermediate State or a change to the membership dates.

**Dates and history.** Date records the event or decision shown by the State. Keep Start and End empty before admission. A subsequent End preserves the original admission date. Rejoining starts another Record. Correct a mistaken entry on its original ID. Look across all membership periods on the Profile, including ended ones. A pending application or refusal confers no membership.

For a date enquiry, count a confirmed period from Start until membership ceases. Flag unknown dates, overlapping periods and changes on the day of a meeting for checking against the underlying evidence. A date-only field cannot establish whether a person resigned before or after a vote on the same day. Never infer membership from hours, an invitation, a form submission or the date of data entry. See the [worked example](records/examples.md#charity-membership).

## How to read a row

- **Profile** identifies the volunteer. **State** points to a States row. Follow that lookup for the Type and the saved action name, such as Accept or Submit.
- **Date** always records when the decision establishing or reconfirming the current State was taken. Offer today for a new action and allow an override. Show the saved date for a correction. SharePoint Created and Modified describe data entry.
- **Start** and **End** describe the item's applicable period. Where both are known, Start must be on or before End. For expiry-based items, End is the last valid day. Leave both blank for Privacy and Photo. An unknown issue date on a certificate imposes no lower bound.
- **Subtype** holds a classification such as a certificate name or DofE level. A free-text field can suggest values already used for that Type. DofE offers Bronze, Silver and Gold.
- **Notes** holds details specific to this item, such as a vehicle registration, pass reference or eDofE ID. Labels can vary by Type.

**Choosing an item and displaying a summary are different operations.** Edit the selected ID even if a newer item exists. An automated update must identify its intended item before writing. If more than one item could be the target, require review. The Profile chip is a summary, never an instruction to overwrite the newest item. Subtype alone cannot distinguish two certificates with the same qualification.

The [SharePoint schema](../sharepoint-schema.md#6-records-list) defines storage. The [Record Type files](../../config/record-types/) define form overrides such as labels, required dates, defaults and choices. The default Notes control accepts plain text and line breaks. The [State definitions](records/states.json) document the agreed configuration. Tracker reads the site's States list at runtime. Match definitions by RecordType and Name. SharePoint lookup IDs belong to their own site.

## Decisions and periods by Type

These are the 35 target States. Each row lists choices, with no required order. A blank period has no universal meaning.

| Type | State choices | Meaning of Start and End |
| --- | --- | --- |
| Privacy Consent | Accept, Decline | Unused |
| Photo Consent | Accept, Decline | Unused |
| Newsletter Consent | Invite, Accept, Decline | Unused |
| Facebook Group | Invite, Accept, Decline | Unused |
| Charity Membership | Invite, Decline, Apply, Admit, Refuse, End | Effective admission and cessation. Rejoining starts a new Record. |
| First Aid Certificate | Valid | Issued if known, expires. Date is when staff checked the certificate. |
| Discount Card | Invite, Accept, Decline, Ready, Valid | Card validity. Ready means available to collect. Valid follows collection. |
| Parking Permit | Invite, Accept, Decline, Submit, Valid | Camera system coverage from the effective date to 31 March. Submit means registrations sent. Valid means confirmed. |
| Bike Park Wales | Invite, Accept, Decline, Redeem | Unused |
| DofE | Request, Approve, Complete, Submit | Participation window from approval onwards. Request has no active dates. Complete and Submit retain the window. |

## State configuration

Each State appears once in the selector. Preselect it if it is the only option. Save the action name through the lookup, for example **Approve**, and use the configured wording on chips. The options for a Type do not depend on the item's previous State.

- `display.stateDate` supplies the label and style for a State that displays Date.
- `display.beforeEnd` and `display.afterEnd` are two presentations of a single State. Store both on the same States row. Require End for an expiry display. A DofE request does not establish a participation period.
- `entryIcon` belongs to the State. Its logic is `Missing` for consent warnings or `Between` for an applicable period. If there is no rule, the State contributes no icon.
- The display styles are Active, Info and Warn. With no style set, use the default appearance.

## What to display

| View | Rule |
| --- | --- |
| Profile chip, Profile filter or Tools summary | Use the latest item for that Profile and Type by Date, comparing full timestamps and breaking exact ties by higher ID. An undated item sorts earliest. Keep earlier items available. For benefits, show any current entitlement alongside pending renewal details on the Profile. |
| Records list and its CSV | Show individual items. Download the visible selection in list order with Name, Email, Type, State, Date, Start, End, Subtype and Notes. The Tools summary keeps one result per Profile and Type. |
| State with one display label | Show the configured label and Date. Keep the saved action name in the selector. |
| State with an expiry display | Use the beforeEnd label and style through End, then afterEnd. Show End. When End is missing, use Date for display. Compare UK calendar dates. |
| Membership | Use the approved periods for Profile membership and dated enquiries. Omit membership badges from Sessions and Entries. |
| Benefits | Answer questions from the Profile. Show a Discount Card ready for collection prominently, including during renewal. Show active and pending Parking Permits together. Show registrations on chips for staff who can edit Records. An acceptance without registrations shows that details are outstanding. |

### Session and Entry indicators

Show four Record indicators to staff running sessions. Two call for immediate action. Two identify individuals for the session date. Apply the same rules to session lists, entry details, recent entries and Profile session histories. Keep warning labels explicit so staff can tell what action to take without opening a Profile or interpreting a generic warning.

| Indicator | When to show | What staff need to know |
| --- | --- | --- |
| No Photo | Latest Photo Consent missing or declined | Manage photography and photo use accordingly. Surface the warning wherever staff can connect a volunteer to session photos. |
| No Consent | Latest Privacy Consent missing or declined | Check the response and follow up where appropriate. Offer the form when consent is missing. No automatic participation or deletion policy is implied. |
| First Aid | Any verified certificate covers the session date | Identify trained volunteers. The separate First Aider on duty label records who was assigned. |
| DofE | Any established award participation window covers the session date | Identify participants even after the award is completed or the report submitted. |

Use current consent even on historic sessions. Distinguish an explicit refusal from an absent answer in the detail. If both permissions are missing, show both warnings. Do not depend on cached warnings for future bookings.

For the two date checks include both boundary days. An unknown certificate Start imposes no lower bound. DofE requires a recorded participation window. Neither completion nor report submission automatically changes its dates.

Membership, benefits and invitations have no session indicators. Keep independent Entry information such as Child, Dig Lead, Regular, Eventbrite and First Aider on duty.

See [worked examples](records/examples.md) for renewals, date boundaries and changes of answer.

## Consent

**Keep one Record per Profile, consent Type and terms version for Privacy and Photo.** Store the terms version in Subtype. Leave Start and End empty. State and Date give the latest answer and when it was given. The audit can show earlier answers where captured. Without that evidence, the first acceptance date may be unknown.

### Responding to the same terms

| Event | Record | New Decision |
| --- | --- | --- |
| First answer, including an initial refusal | Create the item with the supplied State and Date | Accept or Decline |
| New answer to the same question | Update State and Date on the same ID. A reconfirmation advances Date even if State stays the same. | The supplied answer |
| Withdrawal | Save Decline and the withdrawal time on that ID | Decline |
| Acceptance after withdrawal | Save Accept and the new decision time on that ID | Accept |
| Response to revised wording | Create a separate item for the new version. Preserve the earlier item. | Answer on the new ID |
| Missing answer, repeated processing, Profile email edit or publication of new wording alone | No change | None |

Assess Privacy and Photo separately. The Tracker form requires Privacy acceptance. An explicit negative Photo answer is a decision. A missing Eventbrite answer supplies no evidence. For each Type the latest response across versions and addresses determines current permission. Changing terms alone cannot establish consent to the new wording.

### Terms and Email

A submission address is evidence of how someone responded. It does not identify a Privacy or Photo agreement. A different address for the same Profile and terms does not start another Record or withdraw the previous answer. Profile matching is a separate step. For self-service use the verified sign-in address on the Profile. Staff select the Profile address if several are available. Use the attendee address for Eventbrite.

**Open design question.** Records.Notes can show the latest submission address, but changing it loses the earlier value from that row. Decisions currently has no email field. Whether to preserve each address in Decision Notes remains open. The Records CSV Email column is the Profile email. Do not treat it as historical evidence. Newsletter may concern a specific delivery address. Its scope needs a separate decision before applying Privacy and Photo rules to it.

### Eventbrite submissions

All Eventbrite bookings so far used v1.0. Keep that version attached to historic submissions if the wording changes later.

Process each attendee booking once per run. Resolve the Profile and Entry, then handle Privacy and Photo independently, including for an existing Entry. Use the attendee email and original booking timestamp (`attendee.created`). An absent answer is no decision. Flag unrecognised answers, ambiguous links and missing evidence. Never infer a withdrawal or substitute the import time.

Compare the booking instant with Date on the matching Profile, consent Type and terms version. Display UK calendar days, but keep the full instant for comparison. The order in which sessions arrive must not determine the outcome.

| Booking | Record | Eventbrite Decision |
| --- | --- | --- |
| First answer for this item | Create it | Add once |
| Strictly later | Save the answer and Date on the same ID | Add once, including reconfirmation |
| Equal or earlier | Leave every field untouched | Add only if missing, using the submitted answer and original timestamp |

**Eventbrite alone checks for an existing Decision** by Record ID, State lookup ID, decision timestamp and Source `Eventbrite`. Compare equivalent timestamps as the same instant. A Tracker entry cannot stand in for an Eventbrite answer. Two identical Eventbrite answers for that item at the exact same instant are indistinguishable. Different answers at the same instant are distinct evidence, but neither proves it is newer. Flag the conflict for review and retain the existing Record.

Check this key on every retry, including after a failed audit write. An occasional duplicate from overlapping runs is harmless if all four values match. Leave it in the audit. It cannot change the Record or count as a separate confirmation. If the audit check fails, report an unconfirmed write for retry. Never treat a failed read as proof of absence. No booking ID is needed on Records or Decisions. The attendee ID still links the booking to an Entry.

## Decisions and audit

**Tracker writes to Decisions for audit only.** Authorised staff inspect it directly in SharePoint. Tracker uses Records and States alone for current permission, eligibility, views, exports and the decision to update a Record. The [Eventbrite duplicate check](#eventbrite-submissions) affects only whether to append audit evidence.

| Action in Tracker | Append a Decision? |
| --- | --- |
| Create an item with its initial State, including verification of a First Aid certificate | Yes |
| Change State, reconfirm or correct the saved State or decision Date | Yes. Preserve earlier audit entries. |
| Correct only Start, End, Subtype or Notes | No. These are item details. |
| Transfer the item to another Profile, cancel, save unchanged details, replay a fully recorded submission or pass an expiry date | No |

For ordinary Tracker writes, copy the Record ID, resulting State and decision Date. An older Eventbrite submission records its own State and Date even if the Record now says something different. A change to Start or End that accompanies a genuine decision is saved on the Record. Only the decision is logged. SharePoint Created tells staff when the entry was written. **Source** identifies the origin. Use `Tracker` for staff decisions, Bulk Add and the Tracker form, and `Eventbrite` for Eventbrite answers. Direct SharePoint entries may leave Source blank. See the [Decisions columns](../sharepoint-schema.md#6c-decisions-list).

The audit cannot reconstruct every version of an item. A correction to the decision Date and a fresh confirmation can both produce consecutive entries with the same State. Source alone cannot distinguish them. When transferring duplicate Profiles, preserve the original Record IDs and audit links. Moving an item supplies no evidence of a new answer. Review overlapping items rather than combining their dates.

If saving a Record succeeds and logging its Decision fails, retain the saved Record and surface the missing entry for targeted retry. Retrying must neither repeat the Record change nor duplicate the Decision. Historical entries require actual evidence. The existence of a Record alone cannot establish a full decision history.
