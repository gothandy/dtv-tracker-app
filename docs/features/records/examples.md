# Worked examples for Records

These examples use fictional volunteers and UK calendar dates. Apply the [Records design](../records.md) to each item. The examples describe the intended result independently of the screen or import that supplies the facts.

## Consent

Alex accepts Photo Consent on 3 December, declines on 10 December and accepts on 12 December. The Profile chip after the last answer shows **Photo Consent · Accepted · 12 December**. Between the second and third answers, the media warning applies even to a session held on 5 December. The separate Privacy answer keeps its own date.

An earlier booking showing acceptance is evidence about that booking. Importing it again is not another decision by Alex. The policy for resolving older or conflicting answers is open. Earlier decisions belong in the proposed audit history. Displaying the current answer does not require that history.

## Charity Membership

Bea is invited on 3 December, accepts on 5 December and leaves on 12 December. The same membership item moves from Invite to Accept to Remove. The member icon appears on acceptance and clears on removal. The summary after removal shows Removed. A new invitation in February is another item. Bea is still not a member until she accepts it.

An Admin fixing an incorrect acceptance date edits the membership item. That correction does not mean Bea left and rejoined.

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
