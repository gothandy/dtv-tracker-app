# Worked examples for Records

These examples use fictional volunteers and UK calendar dates. Apply the [Records design](../records.md) to each item. The examples describe the intended result independently of the screen or import that supplies the facts.

## Consent

Alex first accepts Photo Consent on 1 January and confirms it again on 6 May. Both answers concern the same email and terms. Each line below shows the result immediately after processing that event. The Privacy answer is handled separately.

| Event | Record ID | State | Date | Start | End | New Decision and Source |
| --- | --- | --- | --- | --- | --- | --- |
| 1 Jan · Eventbrite signup | 101 | Accept | 1 Jan | 1 Jan | — | Accept · Eventbrite |
| 6 May · Tracker form | 101 | Accept | 6 May | 1 Jan | — | Accept · Tracker |
| 7 May · same January ticket fetched again | 101 | Accept | 6 May | 1 Jan | — | None |
| 8 May · staff record a withdrawal in Tracker | 101 | Decline | 8 May | 1 Jan | 8 May | Decline · Tracker |
| 10 May · new Eventbrite booking with acceptance | 102 | Accept | 10 May | 10 May | — | Accept · Eventbrite |

After 6 May, the Record alone shows both the first and latest acceptance. After withdrawal, the same Record shows when consent began and ended. The three Decisions linked to 101 still show the intervening confirmation on 6 May. The media warning applies immediately on withdrawal, including on earlier sessions. Reacceptance leaves 101 closed.

If Alex instead confirms on 6 May using a different address or accepting revised terms, save a new agreement with that submission's Email and Terms. Editing Alex's Profile address alone has no effect on the January agreement.

## Charity Membership

Bea is invited on 3 December, accepts on 5 December and leaves on 12 December. The same membership item moves from Invite to Accept to Remove. The member icon appears on acceptance and clears on removal. The summary after removal shows Removed. A new invitation in February is another item. Bea is still not a member until she accepts it.

Suppose an Admin records Bea's acceptance in Tracker as 4 December by mistake and corrects it to 5 December while Bea is a member. Tracker updates the same Record and appends an Accept entry dated 5 December. Both entries show Source `Tracker`. The audit rows alone cannot tell us whether Bea confirmed again or an Admin corrected the date. Tracker uses 5 December from the Record even if neither audit entry is available.

## First Aid

Alex's certificate expires on 31 December 2026. Store the qualification in Subtype and the printed expiry in End. Start can be unknown. Show **Valid until 31 December 2026** through that day and **Expired 31 December 2026** from 1 January. In SharePoint, filter the certificate items by End to find those expiring in the next six weeks.

A renewal creates another certificate. Check the certificate covering the session date even when a later certificate exists. Holding a valid qualification and being assigned as the session's First Aider are separate facts.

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
