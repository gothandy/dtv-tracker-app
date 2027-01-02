# Worked examples for Records

These examples use fictional volunteers and UK calendar dates. Apply the [Records design](../records.md) to each item. The examples describe the intended result independently of the screen or import that supplies the facts.

## Consent

Alex answers Photo Consent. Privacy has its own Record. Each row below shows the result after one event. Start and End stay blank throughout.

| Event | Record ID | Terms | State | Date | Decision added |
| --- | --- | --- | --- | --- | --- |
| 1 Jan · Eventbrite booking | 101 | v1.0 | Accept | 1 Jan | Accept · Eventbrite |
| 6 May · Tracker form with a different Profile address | 101 | v1.0 | Accept | 6 May | Accept · Tracker |
| 7 May · January ticket fetched again | 101 | v1.0 | Accept | 6 May | None |
| 8 May · withdrawal recorded by staff | 101 | v1.0 | Decline | 8 May | Decline · Tracker |
| 10 May · new Eventbrite acceptance | 101 | v1.0 | Accept | 10 May | Accept · Eventbrite |
| 1 Jun · hypothetical response to revised wording | 102 | v2.0 | Decline | 1 Jun | Decline · Tracker |

On 8 May the media warning applies immediately, including on earlier sessions. On 10 May the latest answer permits photos again. On 1 June the newer refusal takes precedence even though 101 still says Accept. The first acceptance is visible in the audit if captured. The Record alone gives the latest answer for its version.

If Alex's first answer had been Decline, create 101 with Decline and the response Date. A later acceptance of those terms updates 101. Never manufacture an acceptance or withdrawal date from a missing answer.

### Eventbrite arriving out of order

Suppose Tracker already holds the 8 May Decline on 101 when the 1 January booking first arrives. Keep Decline and 8 May on 101. Append Accept, 1 January at the original booking time, Source Eventbrite, linked to 101. Fetching the ticket again adds nothing. An Accept from Tracker at that same instant would have a different Source and would remain separate. If only the audit write failed on 10 May, the retry fills that gap without changing the Record again.

## Charity Membership

Bea accepts the responsibilities on the form on 5 December. DTV confirms admission on 7 December. The two actions have different dates. Each row shows the same item after the event until Bea starts a new application.

| Date | Record ID | State | Start | End |
| --- | --- | --- | --- | --- |
| 3 Dec | 201 | Invite | — | — |
| 5 Dec | 201 | Accept | — | — |
| 7 Dec | 201 | Approve | 7 Dec | — |
| 12 Dec | 201 | End | 7 Dec | 12 Dec |
| 1 Feb | 202 | Invite | — | — |
| 4 Feb | 202 | Accept | — | — |
| 6 Feb | 202 | Approve | 6 Feb | — |

Bea sent notice of resignation to the trustees on 12 December. Record 201 preserves the first period. Bea was a member on 10 December, outside membership on 15 December and a member again on 7 February. For an ordinary written resolution first circulated on 5 February, later approval on 6 February does not qualify Bea for that resolution.

If Bea declines an invitation, record Decline. If the trustees refuse an application, record Refuse and follow the [constitutional procedure](../records.md#charity-membership) outside Tracker. Neither outcome establishes a membership period. A fall in hours alone never changes Approve to End.

## First Aid

Staff check Alex's certificate on 10 January 2026. Save Valid with Date 10 January and append one Decision. The certificate expires on 31 December 2026. Store the qualification in Subtype and the printed expiry in End. Start can be unknown. Show **Valid until 31 December 2026** through that day and **Expired 31 December 2026** from 1 January. In SharePoint, filter the certificate items by End to find those expiring in the next six weeks.

Expiry adds no Decision. Correcting a miscopied expiry changes End alone. A renewal creates another certificate with its own verification. Check the certificate covering the session date even when a later certificate exists. Holding a valid qualification and being assigned as the session's First Aider are separate facts.

## Yearly benefits

Alex's current Discount Card expires on 31 March. Alex accepts next year's card on 5 March. The new item can have planned dates while in Accept. Staff record Valid when the card is usable, setting the actual Start to 8 April. The newer acceptance can appear on the Profile while the old card still covers sessions.

| Session | Discount Card icon | Reason |
| --- | --- | --- |
| 31 March | Yes | Last valid day of the previous card |
| 1 to 7 April | No | Neither card covers these dates |
| 8 April | Yes | First valid day of the new card |

A Parking Permit also has one Record per cycle. Its Notes can hold the vehicle registration. It has no Discount Card icon. For both Types, allow staff to record acceptance before issue. Their form definitions require End even for an invitation.

## One-off benefits

Cal accepts a Bike Park Wales pass directly, without recording an invitation. Staff record Redeem on that pass on 5 December. Cal redeems another pass on 19 May. Both passes remain readable in SharePoint. The Profile shows the May redemption.

## DofE

For a Bronze award, put Bronze in Subtype and the volunteer's eDofE ID in Notes. Request, Approve, Complete and Submit describe one award. Submit means the assessor's report was submitted. The date of each saved State is independent of the participation window.

The default window runs from 1 September to 31 August of the following year. Staff can override it. While the State is Approve, show **Participation ends** through End and **Participation ended** afterwards, with the same End date. Reaching End does not mark the award Complete. Request, Complete and Submit show Date.

The entry badge indicates possible participation on that day. A saved session tag records what staff confirmed. When Alex starts Silver, add another award. Bronze and its details remain available.
