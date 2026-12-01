## How the platform works {start}

The admin portal is where the platform team onboards lot owners, opens parking lots, collects commission, pays owners and handles violations.

### The partner journey from start to finish

1. A business applies on the public partner form, or you enter a phone application in **Partner Onboarding**.
2. You review it and select **Create owner account**. The owner receives an activation email.
3. The owner creates a parking lot and submits its business verification (KYB) from the owner portal.
4. In **KYB Review** you claim the application, run a field survey if needed, check the layout and rate card, then negotiate the lot contract.
5. After the signed contract is uploaded you approve the KYB. The lot goes live and drivers can book it.
6. Every collected payment gets platform commission at the contract rate (or the default rate).
7. At the end of each cycle you generate **Settlements**, approve them and record the bank transfer in **Payouts**.

### Ongoing supervision

- **Sanctions**, **Reviews** and lot misdeclaration cases keep service quality in line with the partner contract.
- **Security & Privacy** holds personal-data requests that have a legal deadline.
- **Audit Log** records who changed what; entries cannot be edited or deleted.

### Using this guide

- Select a topic on the left. The **?** button opens the topic of the screen you are on.
- Switch EN / VI in the header to change the language of the portal and this guide.

## Dashboard {overview/dashboard}

A live picture of the whole platform. It refreshes every few seconds; **Refresh** reloads it immediately.

![Dashboard](/help/admin/dashboard.png)

### What you see

- Current occupancy, active parking sessions (walk-in, booked, abnormal), open disputes and today's figures.
- **Live occupancy by lot**: vehicles parked against gate capacity, by lot or by district. Lots waiting for KYB approval are not counted. A star means gate capacity is not set up and the declared total slots are used.
- **Work queues**: KYB applications, partner applications, contracts to sign, risk flags, refunds, settlements to review, disputes waiting for the owner and personal-data requests.
- **Platform governance**: active sanctions, scheduled setting changes and today's audit entries.
- **Gate device health** by device type.

### How to use it

1. Start the day with **Work queues** and open the cards with overdue items first.
2. Use **View details** or the quick actions to jump to the matching screen.
3. If one card says it could not load, retry that card; the other figures stay valid.

## Partner Onboarding {operations/partner-onboarding}

Applications from businesses that want to join as lot owners.

![Partner application](/help/admin/partner-onboarding.png)

### Statuses

- **Submitted** → **Under review** → **Account issued** → **Activated**.
- **Needs more info** while waiting for the applicant; their update returns it to Under review.
- **Rejected** or **Cancelled** close the application.

### Review an application

1. Filter by status or search by code, business name, tax code, email or phone, then open the application.
2. Select **Start review**. You become the reviewer.
3. Check applicant, business, legal representative, expected scale and the uploaded legal documents.
4. Missing or wrong data: **Request info**, write what to fix and choose which items may be edited. The applicant gets an email with a link; the default deadline is 7 days. The payout bank account and email cannot be edited by the applicant.
5. Not acceptable: **Reject** with a reason. No account is created.
6. Acceptable: **Create owner account**, check the pre-filled payout account against the documents and confirm. The activation email is sent.

### Other actions

- **New application** enters an application received by phone; record the consent to data processing and a call note.
- **Link for applicant** creates a one-time link valid for 7 days. It is shown only once.
- **Resend request email** or **Resend activation** if the email did not arrive; older links stop working.
- **Discard application** closes it and removes an owner account that was never activated. If the owner already activated it, use Suspend or Delete user instead.

## Parking Lots {operations/parking-lots}

Every lot registered by owners, with its status and live occupancy.

![Parking lots](/help/admin/parking-lots.png)

### Find a lot

- Filter by status or city and search by name, city or district.
- Open a lot to see **Information**, **Layout**, **Capacity**, **Hours & Closures**, **Amenities & Photos** and **Pricing**. Information, hours, amenities and prices are edited by the owner; you only view them.

### Layout

1. On the **Layout** tab add a floor if needed, then **Edit layout** to draw roads, entries, ramps and slots.
2. Save a draft while working; drivers keep seeing the published layout.
3. **Publish** creates, updates or switches off parking slots by slot code. Occupied or reserved slots cannot be removed or renamed.
4. **Versions** restores an earlier published layout.

### Incidents

- **Emergency stop** (with a reason) blocks new bookings and check-ins immediately; vehicles inside can leave and affected drivers are notified. **Resume operations** opens the lot again.
- **Suspend lot** issues a listing suspension sanction (level 3) for this lot.

## Capacity Config {operations/capacity-config}

How many vehicles the gate admits at each lot.

![Capacity configuration](/help/admin/capacity-config.png)

### Set the capacity

1. Choose a lot (only active lots are listed).
2. Enter **Total spots**, the **walk-in** limit and the **monthly-pass** limit. The rest is shared, first come first served.
3. **Save**. When the total goes down you confirm once more.

### Rules

- Walk-in plus monthly-pass spots cannot exceed the total.
- The total cannot go below the number of vehicles parked now.
- A limit below current use is allowed: new walk-ins or new passes are refused until enough leave or expire.
- Until a capacity is set, the gate has no limit for that lot.
- If someone else changed the settings, select **Reload** before saving.

## KYB Review {operations/kyb-review}

Verification of each parking lot before it opens for bookings.

![KYB review](/help/admin/kyb-review.png)

### Review steps

1. Open an application and select **Claim review**. The owner can no longer edit it.
2. Check the business licence, fire safety certificate, site photos and the photo location (a warning appears when it is more than 500 m from the lot address).
3. **Schedule field survey** when a visit is needed, then **Record survey result**. Lots over 50 slots need a passed survey.
4. Make sure a layout with at least one active slot is published (**Design layout**) and a rate card is in effect.
5. Create the lot contract, negotiate it and upload the signed copy (see **Lot Contracts**).
6. Select **Approve KYB and open the lot**.

### When something is missing

- **Request more info**: the owner can edit and resubmit.
- **Reject** with a reason: the lot stays pending approval.

### Misdeclaration found after approval

- **Report misdeclaration** on an active lot (one open case per lot). Minor: a warning with a fix deadline, 7 days by default (1–30). Suspected fraud: the lot is suspended and the owner has 24 hours to explain.
- Then **Escalate to suspension**, **Resolve** (reinstates a suspended lot) or **Ban owner** for confirmed fraud. Banning suspends all the owner's lots; lock the owner account separately in **Users**.

## Identity Review {operations/identity-review}

Identity checks (Citizen ID or driver licence) that users submit from their account.

![Identity review](/help/admin/identity-review.png)

### Process a request

1. Open a waiting request, oldest first.
2. Check that the number belongs to the account holder. Only the last digits are shown.
3. **Approve**: the account becomes verified. Or **Reject** with a reason: the number is deleted and the user may submit again.

### What you see

- Name, document type, masked number, submission time and how long it has waited.
- Links to the account and to its history in the audit log.

## Lot Contracts {operations/lot-contracts}

One contract per lot, carrying the platform fee used for commission.

![Lot contracts](/help/admin/lot-contracts.png)

### Create and sign (inside KYB Review)

1. While the KYB is under review, select **Create lot contract**, choose an active contract type, the platform fee (above 0 up to 100%, 2 decimals), the effective date, the term (12, 24 or 36 months) and any special terms.
2. **Preview contract** or download the file and send it to the owner (sending is not automated).
3. **Revise** to change terms: a new version is generated and the old one is superseded.
4. After signature, **Upload signed contract** (PDF, JPG or PNG) and tick the checklist.

### The list

- Filter by status, search by contract number, lot, business or tax code, and open the KYB of each contract.
- **Cancel contract** when the owner disagrees or the KYB is rejected; you can create a new one later.

## Contract Templates {operations/contract-templates}

The contract types offered when creating a lot contract.

![Contract templates](/help/admin/contract-templates.png)

### Create a template

1. **New template**: start from the short form or copy an existing template. Or **Import DOCX** (max 10 MB). AI analysis sends the document text to an external AI provider; turn it off for confidential documents.
2. Edit the header, parties, articles, appendices and signature block; insert fields that are filled automatically.
3. **Save draft**, then **Preview with sample data**.
4. **Activate** once required fields are present and exactly one article is marked as special terms.

### Rules

- Active templates cannot be edited: **Duplicate**, change the copy, activate it.
- **Retire** removes a type from new and revised contracts; signed contracts keep their own files.
- **Rename** changes the name only.

## Users {operations/users}

Accounts of drivers, lot owners, staff and administrators.

![Users](/help/admin/users.png)

### Look up an account

- Filter by role and open a user to see account details, identity status, owner profile and lots, vehicles, recent bookings, sanctions and data requests.

### Actions

- **Suspend** signs the user out and blocks sign-in, until a date or indefinitely. **Reactivate** restores access.
- **Lock owner** records a sanction, locks the account and notifies the owner. With an end date it is a temporary suspension; without one it is a permanent ban. **Unlock owner** lifts the latest owner-level lock; lot sanctions stay.
- **Delete user** anonymises the account and cannot be undone. It is refused while there are open bookings, signed contracts, unpaid settlements or active sanctions.

## Gate Activity {operations/gate-activity}

Read-only monitoring of what happens at the gates.

![Gate activity](/help/admin/gate-activity.png)

### Sessions

- Vehicles entering and leaving all lots, newest first. Filter by status, lot and walk-in; search by session, plate or booking code.

### Devices

- Gate devices registered by owners with type, position, status and last contact.

### Shifts

- Staff shifts with cash totals, differences and flags. Times are Vietnam time.
- Open a shift for details. **Suspend staff** closes the running shift and blocks that account at every assigned lot. Scheduling and cash reconciliation stay with the owner.

## Settlements {finance/settlements}

What the platform owes each owner for a period.

![Settlements](/help/admin/settlements.png)

### How net payout is calculated

- Gross − refunds − money the owner already collected (cash / VietQR) − commission − dispute holds + adjustments + carry-over.
- A negative result is not transferred; it carries to the next period.

### Monthly or weekly routine

1. **Generate** creates drafts for an ended period (or recalculates existing drafts).
2. Open a settlement and check the formula, lines and attached adjustments. **Blocked** settlements show the reason; fix it and **Regenerate**.
3. **Submit for review**. The numbers are frozen.
4. **Approve**, or **Reject** with a reason to return it to draft.
5. Pay it in **Payouts**.

### Good to know

- Approved periods are closed; correct them with an adjustment.
- **Export CSV** uses the filters on screen.

## Payouts {finance/payouts}

Recording the bank transfers of approved settlements.

![Payouts](/help/admin/payouts.png)

### Pay an owner

1. Open **Awaiting payout** and transfer the net amount from the bank, to the owner's payout account (only the last 4 digits are shown here; the full number is on the partner profile).
2. Select **Mark paid**, enter the bank transaction reference and the transfer time (not in the future).
3. Confirm. This cannot be undone; the settlement moves to **Paid**.

### What you see

- **Awaiting payout** lists approved settlements; **Paid** keeps the transfer references.
- The header shows the total still to be transferred.

## Commission {finance/commission}

Platform commission earned from collected payments.

![Commission](/help/admin/commission.png)

### How commission works

- Calculated automatically for every collected payment at the lot's contract rate on the payment date; the default rate applies when no contract is in effect.
- Refunds reduce the commission. **Pending** means not calculated yet, not zero.

### Read the report

1. Choose the period (up to 366 days).
2. Compare **By lot**, **By owner** and **By rate source**; search or sort the rows.
3. **Export CSV** downloads the rows shown. **Change default rate** opens the system setting.

## Adjustments {finance/adjustments}

Manual corrections to what an owner is owed.

![Adjustments](/help/admin/adjustments.png)

### Create and approve

1. **Create adjustment**: choose the owner, a whole amount in VND (positive credits the owner, negative debits; up to 10 billion), the reason and optionally a sanction.
2. A **different** administrator selects **Approve** or **Reject**.
3. Approved adjustments attach to the owner's next draft settlement when it is generated or regenerated.

### Rules

- Adjustments are never edited or deleted. To correct one, **Reverse** it with an opposite amount.

## Sanctions {support/sanctions}

Enforcement of the service commitments in the partner contract.

![Sanctions](/help/admin/sanctions.png)

### Levels

- **L1 Warning** with a correction deadline.
- **L2 Ranking penalty**, at most 30 days.
- **L3 Suspension**: suspends the chosen lots; with no lot selected it temporarily locks the whole owner account.
- **L4 Termination**: permanent ban of the whole owner; you must type the confirmation code.

### Issue and follow up

1. **Issue sanction**, choose the owner and level; the screen may suggest a level from recent history.
2. Select lots, end time, reason, evidence and an optional penalty amount (deducted in the settlement).
3. It starts immediately; the owner is notified and has 5 business days to appeal.
4. If a service did not apply it, open the sanction and select **Retry sync**.
5. Appeal accepted or issued by mistake: **Revoke sanction** with a reason.

## Reviews {support/reviews}

Reviews that lot owners reported.

![Reviews](/help/admin/reviews.png)

### Moderate

1. Work from the oldest report. Filter by rating or lot, or search the text.
2. **Hide review** removes it from the lot page and the rating; **Dismiss report** keeps it.
3. Each decision needs a reason of 10–500 characters, recorded in the audit log.

### What you see

- Reviewer, lot, rating, comment, the owner's reply and the report reason.
- The queue shows the 100 oldest reports; newer ones appear as you handle them.

## Send notification {communications/send-notification}

A message to one user.

![Send notification](/help/admin/send-notification.png)

### Send

1. Find the recipient by name or email.
2. Choose the channel (in-app, email or push) and a template.
3. Edit the title and message and replace every {…} placeholder; check the preview.
4. **Send**, then confirm. If delivery fails the screen shows the reason; the system may retry.

### Channels

- In-app messages arrive in real time. Templates depend on the channel and come in Vietnamese and English.
- Email needs the platform mail server to be configured.

## FAQ {communications/faq}

Published help articles for drivers and lot owners.

![FAQ](/help/admin/faq.png)

### What you can do

- Filter by audience, read the question, category, order, publication date and views.
- This screen is read-only.

### Not available here

- Writing, editing or unpublishing articles.

## Revenue {reports/revenue}

Money collected across the platform.

![Revenue](/help/admin/revenue.png)

### Read the report

1. Choose the period, then narrow by **City → District → Lot**. The filters stay in the address bar.
2. Check gross revenue, platform commission, refunds and successful payments.
3. Compare **Revenue by area** and **Top lots**. "Not final" means some commission is not calculated yet.

### Notes

- Refunds are shown separately from gross revenue; net revenue is what remains.
- Only administrators can view platform revenue.

## System Settings {access/system-settings}

Platform values that take effect in the system.

![System settings](/help/admin/system-settings.png)

### Settings

- **Default platform commission**: used for lots whose contract sets no rate (enter 0.10 for 10%).
- **Settlement cycle**: weekly, every two weeks or monthly.

### Change a value

1. Open the setting and select **Change value**.
2. Enter the new value, the effective date (empty means now, at most 365 days ahead) and a reason.
3. A scheduled change can be cancelled before it takes effect. History is never overwritten; bookings keep the values of the moment they were created.

## Feature Flags {access/feature-flags}

Switches for features.

![Feature flags](/help/admin/feature-flags.png)

### Features

- **Online payment with VNPAY** and **Licence plate recognition**.

### Switch a feature

1. Use the switch, give a reason and confirm.
2. Screens pick up the change within 5 minutes. The buttons are hidden in the web screens; the server does not block the feature yet.

## Roles & Permissions {access/roles-permissions}

What each kind of account can do. Read-only.

![Roles and permissions](/help/admin/roles-permissions.png)

### The four roles

- **Driver** signs up alone. **Lot owner** gets an account after approval or signs up. **Gate staff** are invited by an owner. **Administrator** accounts are created by the system team.
- Select **View accounts** on a card to open the filtered user list.

### Notes

- Permissions are fixed per role and cannot be edited in the portal.
- To change what one person can do, suspend, lock or delete the account in **Users**.

## Holidays {access/holidays}

Public holidays on which holiday rates apply.

![Holidays](/help/admin/holidays.png)

### Maintain the calendar

1. Choose the year.
2. **Add holiday** with the date and name.
3. **Delete** removes a holiday; prices quoted afterwards no longer use the holiday rate on that date.

### What you see

- The holidays of the selected year with date, name and scope.
- Holiday rates come from each lot's rate card.

## Audit Log {access/audit-log}

Who changed what, and when.

![Audit log](/help/admin/audit-log.png)

### Search

1. Filter by area, action, object, date range or search the reason and codes.
2. **View** shows the changed fields before and after (sensitive values masked) and related entries; **Technical details** keeps the raw data.
3. **Export CSV** downloads the filtered entries (up to 10,000 rows).

### Rules

- Entries cannot be edited or deleted.

## Security & Privacy {access/security-privacy}

Personal-data requests with a legal deadline (Decree 13/2023).

![Data subject requests](/help/admin/security-privacy.png)

### Handle by request type

- **Access / Export**: the user views or downloads the data; export completes on download.
- **Correction**: fix the data, then **Mark corrected** with a note.
- **Deletion**: **Approve deletion** anonymises the account and cannot be undone. Not allowed for administrators or owners still operating on the platform.
- **Withdraw consent**: record it, or **Reject** with a note when it cannot be honoured.

### Priority

- Requests are listed by deadline; handle overdue ones first.
