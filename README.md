# StewardFlow

Approvals for churches. Officers raise expense requisitions, income records, programme proposals,
facility bookings and reimbursements. Each one follows a configurable approval route
(Elder in Charge, then First Elder, Treasurer, Pastor and so on), and every approver's signature is attached.

It is white-label: each church sets its own name, logo, currency, phone country and the label it
uses for a line manager ("Elder in Charge", "Ministry Leader"…).

## Run it locally

```bash
npm install
cp .env.example .env      # then set AUTH_SECRET (openssl rand -hex 32)
                          # keep ?connection_limit=1 on the SQLite URL: SQLite allows one writer
npm run setup             # creates the database and loads demo data
npm run dev               # http://localhost:3100
```

For a church with no demo data, skip `npm run setup`, run `npm run db:push`, open the app, and the
**first-run setup** screen creates the church profile and the first administrator.

### Local accounts

`npm run setup` loads Awoshie SDA Church's **2026 departments and officers**, from
`prisma/officers-2026.ts`:
- 29 departments, 82 people, their positions and church offices
- the Elders and Church Board committees

Locally everyone's password is `Steward@2026`. Sign in as **gyateng94@gmail.com** (Emmanuel Gyateng, administrator).

#### A separate local test database

To test without touching the shared (Neon) database in `.env`, use the Postgres on your own computer:

```bash
npm run db:local     # once: creates `stewardflow_local`, applies migrations, loads the officers
npm run dev:local    # runs the app against it on http://localhost:3200 (sends no emails or texts, doesn't use Cloudinary)
```

Everyone in it has the password above. Useful accounts:

| Role | Email |
|---|---|
| Administrator | gyateng94@gmail.com |
| Treasurer | daniel.agyei@awoshiesda.local |
| Assistant Treasurer | priscilla.nyawuta@awoshiesda.local |
| First Elder | isaac.kwasi.asare@awoshiesda.local |
| Auditor | prince.teye@awoshiesda.local |
| Member (Technical Team) | moses.essel@awoshiesda.local |

- The list had no email addresses, so everyone except Emmanuel Gyateng has a placeholder like
  `firstname.lastname@awoshiesda.local`. Real addresses can be added to `KNOWN_EMAILS` in `prisma/officers-2026.ts`.
  An admin can change it in **Members → person → Email → Save**, then **Resend invitation**.
- Elders in Charge aren't in the list. Set them in **Departments** or **Church year**.

**Production:** complete the Setup page, then run `npm run db:officers` to load the same departments and officers
without passwords. Update emails and send invites from Members.

## Deploy on Vercel

You need three things: a Postgres database, a Vercel Blob store and a few environment variables.

1. **Database:** create a Postgres database. Neon (Vercel → Storage → Neon) and Supabase both have free tiers.
   In Vercel → Settings → Environment Variables, set:
   - `DATABASE_URL`: the pooled connection string
   - `DIRECT_URL`: the unpooled one. You can skip it if Neon's `DATABASE_URL_UNPOOLED` is already set.
2. **Files (optional):** with nothing set, signatures, attachments and the logo are saved in the
   database, as in Face2Face.
   - Photos are shrunk in the browser before upload.
   - Each file is capped at 2 MB, and each upload at 4 MB in total, because Vercel limits request size.
   - Church settings shows how much space files use.

   For more room, create a **private** Blob store (Vercel → Storage → Create → Blob) and connect it to the
   project; Vercel adds `BLOB_READ_WRITE_TOKEN`. New files then go to Blob, and files already in the
   database keep working. Files are never public: they're streamed through the app after a permission check.

   To keep **images** (signatures, receipts, photos, the logo) in Cloudinary instead, set `CLOUDINARY_URL`
   (copy it from Cloudinary → Settings → API Keys and put the real key and secret in it). They're stored as private files and still open only through
   the app. PDFs and files uploaded earlier stay where they are, and if Cloudinary can't be reached the image is
   saved in the normal storage.
3. **Environment variables:**
   - `AUTH_SECRET`: run `openssl rand -hex 32`
   - `APP_ORIGIN`: e.g. `https://yourchurch.vercel.app`, used in email and SMS links
   - optionally `SMTP_*` and `MAIL_FROM` (email) and `GIANTSMS_*` (SMS)
4. **Deploy.** Vercel runs `npm run vercel-build`, which:
   - generates the Prisma client for Postgres
   - runs `prisma migrate deploy`, applying any new files in `prisma/migrations`
   - builds the app

   If a migration fails, the deploy fails and the previous version keeps running.
5. Open the site. The first visit shows **Setup**, where you create the church and the first administrator.
   No demo data is loaded in production: `npm run db:seed` refuses to run against a non-local database
   unless you add `-- --force`, e.g. for a staging copy.

**Changing the database schema later:** edit `prisma/schema.prisma`, then create a migration against a
development Postgres database, using either:
- `DATABASE_URL=postgresql://… npm run db:migrate -- --name what_changed`, or
- `prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --script`

Commit the new folder in `prisma/migrations`, and the next deploy applies it. Locally with SQLite, just run
`npm run db:push`.

## How it works

- **Request types** (Admin → Workflows) set the form (amount, line items, payee, required attachments),
  which roles may raise them, and the **approval route**. Each step is approved by one of:
  the requester's Elder in Charge, the department's Elder in Charge, the department head, anyone
  holding a role (e.g. "Treasurer or First Elder"), or a specific person. A step can apply only
  above an amount (e.g. First Elder only from GH₵2,000) and has its own button label ("Confirm receipt").
- **View before approve**: opening a request records a view. Approvers can only act after viewing the
  current version and ticking "I have reviewed…". Every view, approval, return, decline and comment is
  on the timeline.
- **Return / decline**: returning sends it back to the requester to edit and resubmit, and the route restarts.
- **Signatures** are captured at onboarding (draw, type, or photograph one on paper), stored in Vercel
  Blob or the database (`./storage` only with a local SQLite database) and snapshotted onto each approval, so changing your signature
  later never alters signed records. **Preview & print** produces a signed voucher (save it as a PDF).
- **Visibility**: members see their own requests and those of their departments. Elders see the
  departments they oversee. Oversight roles (Pastor, First Elder, Treasurer, Auditor, Admin) see everything.
- **Officers change every year**: memberships are time-bound terms. Move people between departments
  one at a time, or use **Church year** to review every department at once: keep, change office, move,
  end term, and reassign each Elder in Charge. Set **New officers start on** ahead of time: until that date the current
  officers stay in office, and the new ones can only prepare the coming year's budget and programmes. Afterwards the
  outgoing officers can still finish reports for the period they served (for 180 days), approved by the elder of that time. Past terms stay in the history. If a request is stuck
  with someone who left office, an admin can **re-route** its current step.
- If a step resolves to nobody (e.g. no Elder in Charge set), administrators receive it so nothing stalls. No notice is shown on the request.
  A requester who holds the office for a step skips it, so nobody approves their own request.

## Printed forms and payments

Expenses print the church's own paper forms, filled in and signed. Each form gets one A4 sheet:

| Amount | Forms |
|---|---|
| below GH₵100 | Payment Voucher if the payment needs a receipt, otherwise Honour Certificate |
| GH₵100 and above | Expense Request Form, plus the SDA Payment Voucher if the payment needs a receipt, otherwise the Honour Certificate |

The treasurer answers "Does this payment need a receipt?" when recording the payment, so the voucher or
certificate exists from then on. Correcting the answer later swaps the form.

- Both limits and the letterhead lines are set in **Church settings**.
- The REQ NO is the request's reference. Voucher numbers (`PV-`, `SDA-`) and certificate numbers (`HC-`) are issued when the payment is recorded (certificates when the money is confirmed as received), each in its own unbroken sequence.
- **Expense route**:
  1. Elder in Charge.
  2. Pastor or First Elder.
  3. From GH₵5,000 only: the **Treasurer** enters the payment method, cheque or reference no., paid to and received by. These print on the voucher.
- Below GH₵5,000 the treasury can still **Record payment** after approval, so the cheque number prints on the forms.
- **Income route**: the person who records it, then the **Treasurer**, who confirms the amount actually received. The Elder in Charge doesn't approve; they get an email and SMS with the amount received. Any difference from the declared amount is flagged.
- In **Workflows**, each step can be set to print as a signature line (Elder in Charge, Church Pastor, Treasurer) and to collect payment or receipt details.

Upgrading a database created before printed forms existed:

```bash
npm run db:upgrade-forms
```

It switches the Expense, Reimbursement and Income routes (requests already in progress keep theirs) and numbers already-approved expenses.

## Budget & Programmes, departmental reports and Analytics

**Planning cycles** (Admin, then Planning cycles) set the deadlines. Open a yearly *Budget & Programmes* cycle, and
create report periods: one click makes Q1–Q4 for a year, or add any custom period. For each report period, tick
which sections are required. Everything else is optional. **Send reminders** emails and texts the officers of
departments that haven't submitted.

**Budget & Programmes**
1. Officers (head, assistant, secretary, department treasurer) list programmes (title, date, venue, audience,
   objective) and budget lines, optionally linked to a programme, then submit.
2. The **Finance Committee** approves, reduces or declines each budget line. The **Programmes Committee**
   recommends each programme, suggests a new date, or doesn't recommend it. Each committee then completes its review.
3. Either committee can **Ask** about an item and return its part to the department. The department changes it or
   replies, then submits again. The other committee's review, and items already decided, stand.
4. When both are done the plan is **final**. Officers get a summary of requested against approved.
5. During the year the Finance Committee can raise or lower a final budget with a reason (**Change this budget**).
   The original amounts and every change stay on record.

Budget used counts approved expenses from church funds, by the department the money is for. Spending from the
Auxiliary, Welfare or SSF accounts is a department's own money and is shown separately. The position appears on every
expense request, and in full under **My department** for officers and elders.

Committees (Admin, then Committees) have a chair and members. Committee members and oversight roles can see every
department's plans. Plans print with their approved amounts and signatures.

**Departmental reports** follow the Departmental Leader's Report template: introduction, objectives, programmes,
training, evangelism, collaboration, financial summary, achievements, challenges, recommendations and conclusion.
- **Programmes:** pre-filled from the department's reviewed plan for that period. Officers mark each one Held,
  Postponed or Cancelled and add attendance and cost.
- **Financial summary:** filled in automatically (approved budget, income received, money spent in the period).
- **Approval:** the Elder in Charge approves it, and it's filed. The printed report shows only the filled sections,
  signed by the departmental leader and the Elder in Charge.

Plans and reports waiting for someone appear in **My approvals** and are emailed and texted.

**Analytics** is for roles with *Analytics* switched on in Roles (Treasurer, Assistant Treasurer, Auditor, Pastor,
First Elder and Administrator by default). It shows:
- budget against spending per department, with overspends flagged
- spending and income by month
- payments not yet recorded
- a submissions tracker for every cycle
- CSV exports (requests, department summary, budget lines, submissions)

Existing databases: `npm run db:upgrade-planning` (add `-- --demo` for sample data).

## Sign-in: JWT access tokens with rotating refresh tokens

- Signing in issues a **15-minute access token** (HS256 JWT: `sub` = user, `sid` = session) and a
  **30-day refresh token** (random 384-bit value; only its SHA-256 hash is stored in `RefreshToken`).
- Browsers get both as `httpOnly`, `SameSite=Lax` cookies (`Secure` in production). When the access
  token expires, the middleware rotates the refresh token silently: the old one is revoked and a new
  pair is issued.
- **Reuse detection**: presenting a refresh token that was already rotated revokes the whole session
  (both the thief's and the user's copies). A 30-second grace window absorbs parallel browser requests
  that raced on the same token.
- Signing out, an admin deactivating a member, or changing your password (which signs out other
  devices) revokes sessions immediately, even before their access token expires.
- **Forgot password?** on the sign-in page sends a link by email and SMS. It works once, for an hour, and signs out
  every device. The outbox never shows the link. Members who never finished setup get their invitation again.
- **Money received by someone without an account**: a department member enters their name and phone, then they sign on the
  member's device, by a private SMS link (`/sign/<token>`, 7 days, one signature, stored hashed) or on a printed form that is
  photographed. The member is printed as the witness (or as the sender of the link), and Audit lists these payments.
- **Two-step sign-in** (Admin → Two-step sign-in) can be on for everyone or chosen members. They set up an authenticator
  app once, then enter a code only on devices StewardFlow doesn't know (remembered 90 days). Eight one-time backup codes
  cover a lost phone, and an admin can reset it from the member's page. Five wrong codes lock it for 15 minutes.
  Secrets are encrypted with a key derived from `AUTH_SECRET`: **changing `AUTH_SECRET` means everyone sets up again**.
  If the only administrator is locked out: `node --env-file=.env scripts/reset-two-step.mjs their@email`.
- **Admin password reset** (member's page): send a reset link, or set a temporary password. It is shown once, lasts 3 days
  and only lets the member choose their own.
- **My profile → Signed-in devices** lists sessions and can sign them out.
- Deep links survive sign-in: opening a request link from an email or SMS while signed out goes to
  `/login?next=/requests/<id>`, then straight back to that request.

API clients (e.g. a future mobile app) use the same tokens:

```http
POST /api/auth/login     {"email","password","code"?}  -> {accessToken, expiresIn, refreshToken, refreshExpiresIn}
POST /api/auth/refresh   {"refreshToken"}      -> new pair (the old refresh token stops working)
POST /api/auth/logout    {"refreshToken"}      -> 204
GET  /api/auth/me        Authorization: Bearer <accessToken>
```

## Email and SMS

Set up like Face2Face:

- **Email** goes over SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`). Gmail works with
  an app password on port 465. Port 587 uses STARTTLS. Every email has an HTML and a plain-text part.
- **SMS** goes through **GIANT SMS**: set `GIANTSMS_SENDER_ID` and either `GIANTSMS_TOKEN` or
  `GIANTSMS_USERNAME` + `GIANTSMS_PASSWORD`. Phone numbers are normalised to E.164 with the church's
  default country (Church settings), so people can type `024 412 3456`.
- Approvers get an email and an SMS when a request reaches them. Requesters hear when it is approved,
  returned or declined. Invitations and password-change notices go out on both channels.
  Members can switch email or SMS alerts off in **My profile**. An administrator can stop every SMS (they cost money)
  with **Turn off SMS** in Admin → Message outbox; email and app notifications carry on.
- **Phone and computer notifications** (Web Push, free) carry the same messages. Each person turns them on per device,
  from the dashboard or **My profile**. They stop when that device is signed out. On iPhone and iPad the app must be on
  the Home Screen first. There is nothing to set up: the keys come from `AUTH_SECRET`, and `APP_ORIGIN` must be the
  site's real `https://` address.
- Every message goes through the **Message outbox** (Admin): queued, sent, failed with the error,
  or logged (the channel isn't configured). Temporary failures retry automatically. Admins can resend
  queued messages and retry failed ones.

## Stack

Next.js 15 (App Router, server actions) · Prisma (Postgres in production, SQLite locally)
· Tailwind CSS 4 · jose (JWT) · bcryptjs · nodemailer · GIANT SMS · Vercel Blob (or Azure Blob) · libphonenumber-js.
