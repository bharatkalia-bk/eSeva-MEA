# PRD – eSeva (SEWA) Consular Services Portal: Phase 1 Prototype

**Product:** eSeva – Indian Consular Services System (revamp), Ministry of External Affairs (MEA)
**Document type:** Product Requirements Document for build in Claude Code
**Version:** 1.0 · 15 Dec 2026
**Scope of this phase:** One end-to-end flow only: landing page → registration → activation → login → profile → applicant dashboard → apply for a service → submit to Mission → Mission Officer review (approve / reject / raise objection) → applicant resubmits → officer decides → applicant books an appointment slot.

Files that come with this PRD (put them in `/design` in the repo):
- `eseva-applicant-dashboard.html` – approved visual reference for the Applicant Dashboard. Every other screen must look like it belongs to the same system.
- `DESIGN_SPEC.md` – design tokens and component rules for the dashboard.
- `mea-logo.png` – MEA logo lockup (State Emblem in black, "Ministry of External Affairs / Government of India").

---

## 0. Instructions for Claude Code

1. Read this whole document and `/design/DESIGN_SPEC.md` before writing code. Open `/design/eseva-applicant-dashboard.html` in a browser and match its look exactly.
2. Build in the phases in **section 14**. After each phase, run the app and the tests listed for that phase before moving on.
3. Use the stack in **section 3**. Do not add a different UI framework (no Material UI, no Bootstrap theme); build components with plain CSS/CSS modules using the tokens in **section 4**.
4. Everything marked **[CONFIG]** must come from the database or `.env`, not be hard-coded.
5. Seed data in **section 11** must be loaded by `npm run seed` so the full flow can be demonstrated immediately.
6. When something is not specified, follow the SOW rule IDs quoted in brackets (e.g. [BR-A1-06]) and choose the simplest option that satisfies them. Record each such choice in `DECISIONS.md`.

---

## 1. Background

The eSeva portal is MEA's online platform for miscellaneous consular services at Indian Missions abroad (Embassies, High Commissions, Consulates). Applicants register, apply for a service at a chosen Mission, upload documents, respond to objections, and book an appointment after approval. Mission staff scrutinise and decide applications.

The current portal (Java Struts, Oracle) has dated screens, a 6-step text-only landing page, separate menus for each workflow step, 200 KB upload limits, no forgot-password on login, and weak validation (e.g. free-text addresses accepting "22 22"). This revamp rebuilds it on a modern stack with a redesigned, standards-compliant UI.

## 2. Goals of this phase

| # | Goal | Success measure |
|---|---|---|
| G1 | A citizen can register, activate, log in and complete their profile without help | Demo script steps 1–6 (section 13) pass |
| G2 | A citizen can apply for "Certificate of Registration of Birth" at Embassy of India, Washington, with all fields and documents of the current portal, and submit it | Steps 7–11 pass |
| G3 | A Mission Officer can review, raise an objection, approve or reject | Steps 12–16 pass |
| G4 | The objection loop works: applicant edits and resubmits, officer sees the changes, then approves | Steps 17–21 pass |
| G5 | An approved applicant can book a slot and download receipts with QR codes | Steps 22–25 pass |
| G6 | Every screen follows DBIM, GIGW 3.0 and WCAG 2.1 AA | Checklist in section 12 passes; axe-core shows 0 serious/critical issues |

### Out of scope for this phase
Mission Admin portal, Super Admin portal, attendance/fee recording/completion, detail change requests, Inbox, mobile app (Flutter), data migration, online payment (never in scope), Hindi content (toggle shown but English only), reports and analytics, recommended features F1–F20 except where listed. These come in later phases; design the data model so they can be added without breaking changes.

---

## 3. Technology stack

| Layer | Choice |
|---|---|
| Frontend | React 18 + TypeScript, Vite, React Router, TanStack Query, React Hook Form + Zod |
| Styling | CSS Modules + global `tokens.css` (section 4). Font: Noto Sans + Noto Sans Devanagari (Google Fonts) |
| Backend | Node.js 20, NestJS + TypeScript |
| ORM / DB | Prisma + PostgreSQL 16 |
| Auth | Email + password (bcrypt), JWT access token (15 min) in httpOnly secure cookie + refresh token (rotating) |
| Captcha | Server-generated SVG captcha (`svg-captcha`), stored hashed with 5-minute expiry |
| Files | Local disk in dev (`/storage`), behind a `StorageService` interface so S3/NGC storage can be added later |
| PDF + QR | `pdfkit` + `qrcode` |
| Email | Nodemailer → **Mailpit** in dev (docker-compose); all emails viewable at http://localhost:8025 |
| Tests | Vitest (unit), Supertest (API), Playwright (E2E) + `@axe-core/playwright` |
| Repo | Monorepo: `apps/web`, `apps/api`, `packages/shared` (shared Zod schemas & types) |
| Run | `docker-compose up` starts Postgres + Mailpit; `npm run dev` starts web (5173) and api (3000) |

---

## 4. Design system (applies to every screen)

### 4.1 Standards
- **DBIM v3:** one primary colour group (Blue), functional palette, Noto Sans, State Emblem lockup (black emblem on white background), footer in the key colour, icons only in key colour or white, gradients only between two shades of the chosen group.
- **GIGW 3.0:** Government identity in header, accessibility controls, skip link, policy pages in footer, Web Information Manager, last updated date, link to National Portal of India.
- **WCAG 2.1 AA:** contrast ≥ 4.5:1 (text) / 3:1 (large text and UI graphics), status never by colour alone, visible focus, keyboard operable, semantic HTML, form errors announced.

### 4.2 Tokens (`apps/web/src/theme/tokens.css`)
```css
:root{
  --blue-key:#162F6A; --blue-main:#214AAB;          /* DBIM Blue group – VERIFY against DBIM Fig.1 */
  --blue-tint-border:#DCE4F3; --blue-tint-bg:#FAFBFE; --blue-tint-soft:#E9EEF8; --blue-line:#BFCDEF;
  --workspace-bg:#F9FAFD; --card-gradient:linear-gradient(135deg,#162F6A 0%,#214AAB 100%);
  --white:#FFFFFF; --linen:#EBEAEA; --text:#150202; --text-muted:#606060;
  --grey-01:#C6C6C6; --grey-02:#8E8E8E;
  --success:#198754; --success-bg:#D1E7DD; --success-text:#0F5132;
  --warning:#FFC107; --warning-bg:#FFF3CD; --warning-text:#664D03;
  --error:#DC3545;   --error-bg:#F8D7DA;   --error-text:#842029;
  --info:#0D6EFD;    --info-bg:#CFE2FF;    --info-text:#084298;
  --focus-outline:3px solid #150202; --focus-halo:0 0 0 5px #BFCDEF;
  --font:'Noto Sans',system-ui,sans-serif; --font-hi:'Noto Sans Devanagari','Noto Sans',sans-serif;
  --r-card:12px; --r-ctrl:8px;
}
*:focus-visible{outline:var(--focus-outline);outline-offset:2px;box-shadow:var(--focus-halo)}
```
Type: H1 26–32px/700, H2 18–20px/700, body 15–16px, small 13–14px, never below 12px. Line height 1.5 for body.

### 4.3 Shared shell components
| Component | Spec |
|---|---|
| `GovStrip` | 5px tricolour bar (#FF9933 / #FFFFFF / #138808), `aria-hidden` |
| `UtilityBar` | Background `--blue-key`, white 13px text. Left: "भारत सरकार \| Government of India" (Hindi in `lang="hi"`). Right: Skip to main content · Screen Reader Access · A- / A / A+ (changes root font size 87.5% / 100% / 112.5%, saved in localStorage) · High contrast toggle (adds `.hc` class: black background, white text, yellow links) · English / हिंदी toggle (Hindi shows "Hindi version coming soon" toast in this phase) |
| `AppHeader` | White, 4px bottom border `--blue-line`. MEA logo (58px high, alt text "State Emblem of India – Ministry of External Affairs, Government of India") · vertical divider · "Consular Services" (22px/700) + "SEWA · Indian Consular Services System" (13px). Right side differs per screen (see each screen) |
| `Sidebar` (portals only) | 250px, `linear-gradient(180deg,var(--blue-key),var(--blue-main))`, white text 15px, active item = white pill with `--blue-key` bold text and `aria-current="page"`, count badges, technical support box at bottom (support-eccss[at]nic[dot]in) |
| `AppFooter` | Background `--blue-key`. Row 1 links: Website Policies, Terms of Use, Privacy Policy, Copyright Policy, Hyperlinking Policy, Accessibility Statement, Help, Sitemap, Feedback, Contact Us (each a simple static page). Row 2: "Content owned and maintained by Ministry of External Affairs, Government of India." + "Web Information Manager: [CONFIG name, designation · email]". Right: "Last updated: {build date}" · "National Portal of India" (https://www.india.gov.in, opens in new tab with "(opens in new tab)" for screen readers) · "Hosted on National Government Cloud (NGC)" |
| `Button` | Primary: `--blue-main` bg, white text, 600 weight, radius 8, min height 44px. Secondary: white bg, `--blue-main` 1.5px border and text. Danger (reject only): `--error` bg, white text. Disabled: `--grey-01` bg, `--text-muted` text, `aria-disabled` |
| `StatusChip` | Pill, 13px/600, always shows text. Mapping in section 6.3 |
| `StatusCard` | Gradient card as in the dashboard reference; Objected-style emphasis = 3px `--warning` outline + "ACTION NEEDED" pill |
| `FormField` | Label above input (14px/600), required marker "*" plus `aria-required`, hint text under label, error text in `--error-text` with icon and `aria-describedby`, input 44px high, 1px `--grey-02` border, radius 8, focus ring per tokens |
| `Captcha` | SVG image + refresh button (`aria-label="Get a new captcha"`) + text input + "Audio captcha" link (reads characters via Web Speech API) |
| `Stepper` | Horizontal steps with number, label and state (done ✓ / current / pending); `aria-current="step"` |
| `Modal` | Focus-trapped dialog with `role="dialog"`, `aria-modal`, Esc to close, returns focus to opener |
| `Toast` | `role="status"` (success/info) or `role="alert"` (error) |
| `Table` | `<table>` with hidden `<caption>`, `<th scope="col">`, first cell `<th scope="row">`, header row `--blue-main` bg white text, rows separated by Linen lines, wraps in horizontal scroll box on small screens |

### 4.4 Responsive rules
- ≥ 1280px: layouts as described.
- 768–1279px: sidebar collapses into a hamburger drawer (button with `aria-expanded`); grids drop to 2–3 columns.
- < 768px: single column; status cards 2 per row; tables become stacked cards; header search moves into the drawer.
- Session idle timeout 15 min [CONFIG]; at 13 min show a modal "Your session will end in 2:00" with **Stay logged in** and **Log out** [BR-C2-01, BR-C2-02].

---

## 5. Roles in this phase

| Role | How created | Can do |
|---|---|---|
| Applicant | Self-registration | Everything in section 7 |
| Mission Officer | Seeded (section 11) | Everything in section 8, only for applications of their own Mission [BR-O2-01] |

Assignment: Mission Admin is out of scope, so **submitted applications are auto-assigned** to an active officer of the same Mission, round-robin by lowest pending count. Status passes SUBMITTED → ASSIGNED automatically. An application stays with the same officer until closed [BR-O2-02].

Approval levels: all services in this phase are **single-level** (officer approval is final) [BR-O3-03]. Keep a `approvalLevels` column on `MissionService` (default 1) for later.

---

## 6. Application lifecycle

### 6.1 Statuses (subset of SOW section 6)
| Code | Label shown | Set by | Meaning |
|---|---|---|---|
| SAVED | Saved, not submitted | Applicant | Draft with application number, editable |
| SUBMITTED | Submitted | System | Sent to Mission, locked |
| ASSIGNED | Assigned | System (auto) | In an officer's queue |
| UNDER_SCRUTINY | Under scrutiny | System | Officer opened it [BR-O3-01] |
| OBJECTION_RAISED | Objection raised | Officer | Returned to applicant with remarks |
| RESUBMITTED | Resubmitted | Applicant | Corrected, back with the same officer [BR-A7-06] |
| APPROVED | Approved | Officer | Acknowledgement receipt generated |
| REJECTED | Rejected | Officer | Closed permanently [BR-O3-05] |
| APPOINTMENT_BOOKED | Appointment booked | Applicant | Slot booked |

### 6.2 Transitions (enforce on the server in one `ApplicationWorkflowService`)
```
SAVED --submit--> SUBMITTED --auto--> ASSIGNED --officer opens--> UNDER_SCRUTINY
UNDER_SCRUTINY --approve--> APPROVED --book slot--> APPOINTMENT_BOOKED
UNDER_SCRUTINY --reject--> REJECTED (final)
UNDER_SCRUTINY --raise objection--> OBJECTION_RAISED --resubmit--> RESUBMITTED --officer opens--> UNDER_SCRUTINY
APPOINTMENT_BOOKED --cancel/reschedule (applicant)--> APPROVED (rebook)
```
- Any other transition returns HTTP 409 with a clear message.
- Every transition writes a `StatusHistory` row: application, from, to, actor user, actor role, remarks (public), internal remarks, timestamp, IP [SOW §6, BR-O3-07].
- Objection rounds are unlimited and have no deadline [BR-A7-01, BR-A7-02].
- No officer action is allowed while status is OBJECTION_RAISED [BR-O3-06].

### 6.3 Status chip colours (DBIM functional palette)
| Status | Chip |
|---|---|
| SAVED | Linen bg, `--text-muted` text |
| SUBMITTED, ASSIGNED, UNDER_SCRUTINY, RESUBMITTED | `--info-bg` / `--info-text` |
| OBJECTION_RAISED | "! Objection raised", `--warning-bg` / `--warning-text`, 1.5px `--warning` border |
| APPROVED, APPOINTMENT_BOOKED | `--success-bg` / `--success-text` |
| REJECTED | `--error-bg` / `--error-text` |

---

## 7. Applicant journey – screens and requirements

### 7.1 Landing page `/`
Public page; GIGW + DBIM. No sidebar.

**Layout (top to bottom):**
1. `GovStrip`, `UtilityBar`, `AppHeader` – right side: **Login** (secondary button) and **Register** (primary button).
2. **Main navigation bar** (white, Linen bottom border, 15px): Home · About eSeva · Services · How to Apply · Missions · FAQs · Contact Us. Current item underlined 3px `--blue-main`. Collapses to a menu button below 768px.
3. **Hero** (background `--card-gradient`, white text, 48px padding):
   - H1 "Consular services at Indian Missions abroad, online" (32px).
   - Paragraph: "Apply for miscellaneous consular services at Indian Embassies, High Commissions and Consulates, upload your documents, track your application and book your visit."
   - Buttons: **Register as a new user** (white bg, `--blue-key` text) and **Login** (white outline).
   - Note: "eSeva does not cover passport, visa or OCI services." with links to Passport Seva and the relevant portals.
   - Right side (≥ 1024px): **Track application** card (white, radius 12): Application number, Applicant date of birth, Captcha, **Track** button. Result shows only status and Mission name [F13, BR-F13-01..03]. Repeated wrong attempts → 15-minute block.
4. **How it works** – 6 steps as a horizontal stepper with icons (key-colour line icons): 1 Register · 2 Activate & log in · 3 Apply & upload documents · 4 Verification by the Mission · 5 Book an appointment · 6 Visit the Mission. Each step has a one-line description.
5. **Find your Mission** – Country select → City/Mission select (searchable comboboxes, keyboard accessible) → card showing Mission name, type, address, working hours, time zone and the list of services offered, with **Apply for this service** (goes to login, then straight to the apply wizard with Mission + service pre-selected). Data from seeded Missions. Replaces the old flat list of ~180 cities.
6. **Services** – grid of service cards (title, one-line description, "Available at N Missions").
7. **Notices** – latest 3 portal-wide notices (date block style as on the dashboard).
8. **FAQs** – 6 accordion items (`<details>/<summary>` or ARIA accordion): Which services are on eSeva? · What documents do I need? · How do I pay the fee? (at the consulate, after approval) · What if my application gets an objection? · How do I book or change an appointment? · I didn't get the activation email.
9. **Contact & help** – Technical support: support-eccss[at]nic[dot]in; "For service-related questions contact your Mission" link to Find your Mission.
10. `AppFooter`.

### 7.2 Register `/register`
Two-column page: left 40% blue gradient panel with "Create your eSeva account" and 3 bullet benefits; right 60% white form card (max 640px). On < 1024px the left panel becomes a short banner.

**Fields** (from the current portal + SOW A1):
| Field | Rules |
|---|---|
| First name * | Letters, spaces, `.`, `'`, `-`; 1–50 chars |
| Surname | Same rules, optional |
| Email * | Valid email, lowercased; unique [BR-A1-01] |
| Mobile number * | Country code select (default by nationality) + number; validated with `libphonenumber-js` for that country |
| Date of birth * | Date picker + typed DD-MM-YYYY; must be in the past; applicant must be 18+ to register (minors applied for by parents) [CONFIG] |
| Passport number * | Uppercase, 6–9 alphanumeric [CONFIG regex]; unique [BR-A1-02] |
| Nationality * | Select, default INDIA |
| Password * | Min 8, upper, lower, number, special [BR-A1-03]; live checklist; show/hide button |
| Confirm password * | Must match |
| Captcha * | Required [BR-A1-09..11] |
| I agree to the Terms of Use and Privacy Policy * | Checkbox with links (DPDP consent) |

- Validate on blur and on submit; show an error summary at the top on submit failure (links to each field) and focus it.
- Email already registered → message with "Forgot password?" link [BR-A1-01]. Passport already registered → "This passport is already registered. Please contact your Mission." [BR-A1-02].
- On success: account created **inactive**; 6-digit OTP sent to email (valid 24 h [CONFIG], BR-A1-04); redirect to `/activate?email=…`.
- Note under the form: "The activation code is sent to your email only."
- Links: "Already registered? Log in" · "Didn't activate yet? Activate account".

### 7.3 Activate account `/activate`
Card with email (pre-filled, editable), 6 single-digit OTP boxes (auto-advance, paste support, `aria-label="Digit 1 of 6"`…), **Activate** button, **Resend code** (requires captcha [BR-A1-12], allowed once per 60 s, max 5 per hour). Success → toast "Account activated. Please log in." → `/login`. Expired code → "This code has expired. Request a new one." Also support an activation link in the same email (`/activate?token=…`).

### 7.4 Login `/login`
Same two-column pattern as register. Fields: Email *, Password * (show/hide), Captcha *. **Log in** button. Links: Forgot password? · New user? Register · Didn't get the activation email? Activate account.
- Inactive account → blocked with "Your account is not activated." + **Resend activation code** [BR-A1-05].
- 5 wrong passwords → lock 30 min [CONFIG] + alert email [BR-A1-06]; show remaining attempts after the 3rd failure.
- Success → applicant with incomplete profile goes to `/profile/complete`; otherwise `/dashboard`. Officer goes to `/officer/dashboard`. Record last login time and IP.

### 7.5 Forgot / reset password `/forgot-password`, `/reset-password?token=`
Email + captcha → "If this email is registered, we have sent a reset link." (no account enumeration). Link valid 30 min, single use [BR-A1-07]; new password must meet the policy and differ from the last 3. On success all sessions end; confirmation email.

### 7.6 Complete profile `/profile/complete` and My Profile `/profile`
Required after first login; **Apply for a Service is disabled until mandatory profile data is saved** [BR-A2-01].

Shown as a 3-step stepper: **Passport details → Personal details → Contact & address**, each a card with a Save & continue button, plus a final review.

| Section | Fields (current portal) |
|---|---|
| Passport details | Passport number (locked from registration, lock icon + "Request a change" link – disabled in this phase with tooltip) · Issue date * · Place of issue * · Expiry date * (must be after issue date; if expired, block applying [BR-A2-03]) · Passport copy (PDF/JPG/PNG ≤ 2 MB, optional in this phase) |
| Personal details | First name, Surname (locked) · Gender * (Male/Female/Transgender/Prefer not to say) · Date of birth (from registration, locked) · Place of birth * · Country of birth * · Occupation * · Father's full name * · Mother's full name * · Marital status * (Single/Married/Divorced/Widowed/Separated) · Spouse's full name (required when Married) · Photograph (JPG/PNG ≤ 1 MB, optional) |
| Contact & address | Mobile (from registration, editable) · Alternate number · Email (locked; changed via Settings later) · Nationality · **Current address abroad**: Address line 1 *, Line 2, City *, State/Province, Postal code *, Country * · **Permanent address in India**: Address line 1 *, Line 2, City/Town *, District *, State * (select of Indian states/UTs), PIN code * (6 digits) |

- No more free-text single-field addresses; "22 22" style input must fail validation (min 5 chars for line 1, must contain a letter).
- My Profile page shows the same data read-only in cards with an **Edit** button per section; changes apply to future applications only [BR-A2-04]; every change is logged [BR-A2-05].
- Passport expiring within 6 months → banner on profile and an Action required item on the dashboard.

### 7.7 Applicant dashboard `/dashboard`
**Build exactly as `/design/eseva-applicant-dashboard.html`** with live data. Summary of components (details in DESIGN_SPEC.md):
- Greeting "Good morning/afternoon/evening, {firstName}" (by user's local time) + "Last login: {date, time, zone} · View login history" (history page lists last 10 logins with IP – simple table).
- **Apply for a Service** button (primary) top-right; disabled with tooltip if profile incomplete or passport expired.
- 5 status cards: Total Applications (excludes SAVED) [BR-A3-03], Under Process (SUBMITTED, ASSIGNED, UNDER_SCRUTINY, RESUBMITTED) [BR-A3-04], Approved (APPROVED + APPOINTMENT_BOOKED), Objected, Rejected. Each links to My Applications filtered.
- **Action required** list, generated by rules: OBJECTION_RAISED → "Respond"; APPROVED without appointment → "Book appointment" (shows Mission address and hours); SAVED → "Submit to Mission" (shows days left before auto-delete [BR-A4-08]); passport expiring < 6 months → "Update". Empty state: "Nothing needs your attention right now." with an illustration-free icon.
- **Application journey** for the most recent application that needs action (else most recently updated).
- **Mission notices** – active notices for Missions where the user has open applications; if none, portal-wide notices.
- **My recent applications** – last 4 by updated date: Application No. (link) · Service · Submitted on ("—" for drafts) · Last updated · Status.
- **Empty state for new users** (no applications): replace cards row + action list with a welcome panel: "Start your first application" + 3 mini-steps + Apply button.

### 7.8 Apply for a Service – wizard `/apply`
A 5-step wizard with a `Stepper` at the top: **1 Mission & service → 2 Application form → 3 Documents → 4 Review & declaration → 5 Submitted**. A draft (status SAVED) and its application number are created when step 2 is first saved [BR-A4-07]. The user can leave and continue later from My Applications.

**Step 1 – Mission & service** (current portal: Country → Mission → Service)
- Cascading searchable selects: **Country *** → **Mission *** (shows only active Missions in that country, label "Embassy of India, Washington") → **Service *** (only services active at that Mission) [BR-A4-01].
- When a service is chosen, show a **service information panel** before continuing [SOW A4]: description and eligibility; documents required (marked Mandatory/Optional); fee (amount + currency, "payable at the consulate after approval"); approval process ("Single-level: decided by the consular officer"); Mission instructions; Mission address, working hours, time zone.
- If the user already has an open (non-final) application for the same service and Mission → warning dialog "You already have an open application (WAS/CRB/2026/000124). Continue anyway?" [BR-A4-06].
- Button: **Continue to form**.

**Step 2 – Application form** (dynamic, driven by `ServiceFormSchema`, see 9.3)
- Top card "Applicant (from your profile)" – read-only name, passport number, DOB, contact; link "Edit profile" (opens in new tab).
- Form sections rendered from the schema; for **Certificate of Registration of Birth** use exactly the fields in section 10.1.
- Helpful extras:
  - "I am the father / I am the mother / Neither" radio at the top: pre-fills that parent's name, nationality and passport details from the profile (still editable).
  - Date fields: date picker + typed input; logical checks (child DOB not in future; passport expiry after issue).
  - Character counters on 100-char address fields.
- Buttons: **Save draft** (secondary) and **Save & continue** (primary). Autosave every 60 s while editing (toast "Draft saved").
- Mandatory fields missing → cannot continue [BR-A4-05].

**Step 3 – Documents**
- Info box: "Upload each document in its own slot. Accepted: PDF, JPG or PNG, up to 2 MB each [CONFIG per document]. Images are converted to PDF automatically." (Server renames files; users no longer need to avoid dots in file names.)
- One **upload card per required document** (from the Mission–service checklist, section 10.2): document name, instruction, Mandatory/Optional tag, drag-and-drop zone + "Choose file" button, then file name, size, **View** (opens in viewer modal), **Replace**, **Remove**. Progress bar while uploading. Counter at the top: "7 of 10 mandatory documents uploaded".
- Server checks: MIME sniffing (not just extension) [BR-A4-02]; size [BR-A4-03]; PDF opens, not password-protected, not blank [F7]; malware scan via ClamAV container if available, otherwise a stub that logs "scan skipped" in dev [BR-A4-04]. Errors are shown on the card with the reason.
- **Continue to review** enabled only when all mandatory documents are uploaded.

**Step 4 – Review & declaration**
- Collapsible sections: Mission & service · Applicant · each form section · Documents (list with View links). Each section has **Edit** (jumps back to that step).
- Fee box: "Fee: USD 20 [seeded], payable at the consulate after approval. The fee in force on the date you submit will apply." [BR-A5-04]
- Declaration checkbox * : "I declare that the information given is true and complete, the documents uploaded are genuine, and my passport and the parents' passports are valid. I understand that false information may lead to rejection." [BR-A5-02]
- **Submit to Mission** (primary). Confirmation modal: "Submit WAS/CRB/2026/000125 to Embassy of India, Washington? You cannot edit it after submitting unless the Mission raises an objection." → Submit / Cancel.
- Server re-validates everything; missing items → list them [BR-A5-01]; service deactivated → block [BR-A5-05].

**Step 5 – Submitted**
- Success panel with check icon: "Application submitted", application number (large, with copy button), Mission, service, submitted date/time, current status chip "Submitted".
- "What happens next" list: assigned to an officer → scrutiny → you'll get an email if they need anything → after approval, book an appointment.
- Buttons: **Go to dashboard** · **View application** · **Download application (PDF)**.
- Emails: confirmation to applicant; new-assignment email to officer (section 9.5).

### 7.9 My Applications `/applications`
- Tabs with counts: All · Action required · Drafts · In progress · Approved · Rejected.
- Search by application number or service; filters: status, service, date range.
- Table: Application No. · Service · Mission · Submitted on · Last updated · Status · Next action (button: Continue / Respond / Book appointment / View).
- Drafts can be deleted (confirm) [BR-A6-03]; submitted ones cannot.
- Applications needing action are listed first [BR-A6-04].

### 7.10 Application detail `/applications/:id`
- Header: application number, service, Mission, status chip, primary next action.
- **Timeline** (vertical): every status change with date/time (in the user's time zone and Mission's time zone on hover) and **public** remarks from the officer [BR-A6-02]; internal remarks never shown [BR-A10-03].
- Tabs: Details (read-only form) · Documents · Receipts (after approval / booking).
- Download submitted application as PDF.

### 7.11 Respond to objection `/applications/:id/respond`
Reached from the dashboard **Respond** button or detail page.
- Yellow-bordered panel at the top: "Objection raised on {date} by the consular officer" with the officer's remarks (and, if the officer flagged items, the list of flagged fields/documents – see 8.4).
- The application opens in edit mode with the same wizard steps 2–4 (Mission & service locked). Flagged fields/documents highlighted with a warning border and the remark beside them.
- **Resubmit to Mission** (from review step) with declaration checkbox again. Blocked if nothing changed: "You haven't changed anything since the objection." [BR-A7-04].
- On resubmit: new **version** saved (previous versions read-only, kept for officer) [BR-A7-05]; status → RESUBMITTED; returns to the same officer [BR-A7-06]; emails to applicant and officer.

### 7.12 Book appointment `/applications/:id/book`
Available only when status is APPROVED [BR-A9-01] and no active appointment exists [BR-A9-05].
- Left: month calendar for the booking window (default 30 days [CONFIG], BR-A9-02). Day states: Available (white with blue number), Limited (≤ 20% seats left, small "Few left" text), Full, Closed/Holiday (greyed with "Closed" label for screen readers). Weekends per Mission working days.
- Right: selected day's slots as buttons "09:30 – 10:00 · 3 seats left"; full slots disabled with "Full" text [BR-A9-03]. Times shown in **Mission local time** with the zone (e.g. "EST").
- Confirmation panel: date, time, Mission address, "Bring originals of all uploaded documents and the fee." → **Confirm booking**.
- Seat check happens inside a DB transaction with row lock; if the last seat was just taken → "Sorry, this slot was just booked. Please choose another." [BR-A9-04].
- Success: status APPOINTMENT_BOOKED; appointment receipt PDF with unique QR [BR-A9-07]; email confirmation with the PDF attached.
- Reschedule/cancel allowed until 24 h before the slot [CONFIG], max 2 reschedules [F5, BR-F5-02/03]; old receipt QR becomes "Not valid" [BR-A9-09]; seat freed immediately [BR-F5-04].

### 7.13 Receipts & QR verification
- **Acknowledgement receipt** (generated on approval, emailed) [BR-A8-01]: A4 PDF with MEA logo, title "Acknowledgement Receipt", application number, applicant name, passport number, service, Mission, approval date, approving authority ("Consular Officer, Embassy of India, Washington"), unique QR code, footer "Verify at {baseUrl}/verify". Format to be replaced by MEA's sample when provided [BR-A8-02].
- **Appointment receipt**: same style + appointment date/time (local), Mission address, documents to carry.
- **Receipts & Downloads** page `/receipts`: list of receipts per application; re-download marked "DUPLICATE" with the same QR [BR-A8-03, BR-A9-08].
- **Public verification** `/verify/:token`: shows only application number, applicant name (partly masked, e.g. "B***t K***a"), status and Mission; superseded/cancelled → "Not valid" [BR-A8-05, BR-A8-06]. If an officer is logged in and the application is in their Mission, redirect to the officer review page [BR-O4-07].

---

## 8. Mission Officer portal

Same shell as the applicant portal (GovStrip, UtilityBar, AppHeader, gradient Sidebar, AppFooter, `--workspace-bg` work area, white panels with Linen borders). Header right: search ("Application no., applicant name or passport no.") + officer avatar with name and "Consular Officer · Washington".

Sidebar: Dashboard · Applications (badge = new + resubmitted) · Appointments · Help · Logout.

### 8.1 Officer login
Same `/login` page. Seeded officers must change password on first login [BR-ST-06] (simple change-password screen).

### 8.2 Officer dashboard `/officer/dashboard`
- Greeting + last login line + Mission name ("Embassy of India, Washington · local time 08:42 EST").
- **6 status cards** (same gradient style): New (ASSIGNED, not yet opened) · Resubmitted · Under scrutiny · With applicant (OBJECTION_RAISED) · Approved (this month) · Rejected (this month). Resubmitted card gets the yellow "ACTION NEEDED" emphasis when > 0. Each links to the queue filtered [BR-O1-03].
- **My queue** panel (2fr): top 8 applications to work on, resubmitted first, then oldest first [BR-O2-03]: Application No. · Applicant · Service · Received on · Days waiting · Status · **Open** button.
- **Pending by age** panel (1fr): horizontal bars for 0–7, 8–15, 16–30, > 30 days (counts, with numbers shown as text) [F4-lite].
- **Today's appointments** panel: time, applicant, application number (view only in this phase).

### 8.3 Applications queue `/officer/applications`
- Tabs with counts: New · Resubmitted · Under scrutiny · With applicant · Approved · Rejected · All.
- Search (application no., name, passport no.) and filters (service, date range).
- Table: Application No. · Applicant · Passport No. (masked except last 4 [BR-M1-03]) · Service · Received on · Last action · Days waiting · Status · Open.
- Only applications assigned to this officer [BR-O2-01].

### 8.4 Review application `/officer/applications/:id`
Opening an ASSIGNED or RESUBMITTED application sets UNDER_SCRUTINY automatically [BR-O3-01].

**Layout (two panes, ≥ 1280px):**
- **Top bar**: Application No. · service · applicant name · status chip · received date · "Version 2 of 2" (if resubmitted).
- **Left pane (45%)**, tabs:
  - **Details** – applicant profile block + all form sections, read-only, in label/value grid. For RESUBMITTED: fields changed since the previous version are highlighted (`--warning-bg` background + "Changed" tag) and a toggle **Compare with previous version** shows old → new values side by side [F2].
  - **Documents** – list of documents with status (new/replaced/unchanged in this version); clicking one shows it in the right pane.
  - **History** – full timeline: status changes, objection rounds with public and internal remarks, versions with links.
- **Right pane (55%)** – built-in **PDF/image viewer** (pdf.js): page navigation, zoom in/out, fit width, rotate, keyboard shortcuts; no download needed [SOW O3]. Document selector dropdown above it.
- **Sticky action bar** at the bottom of the screen: **Raise objection** (secondary, warning icon) · **Reject** (danger) · **Approve** (primary). Disabled when status is OBJECTION_RAISED, APPROVED or REJECTED, with a reason tooltip [BR-O3-06]. Also **Add internal note** link.

**Raise objection modal**
- "Remarks to the applicant *" textarea (min 10 chars) [BR-O3-02] with a **standard remarks** picker (seeded list, e.g. "Passport copy not clear", "Document not signed", "Address proof missing") that inserts text [F8-lite].
- Optional: tick specific **fields** and **documents** that need correction (checkbox list grouped by section) [F1-lite]; ticked items are highlighted for the applicant.
- Optional internal remarks (Mission-only).
- **Send objection** → status OBJECTION_RAISED; emails applicant (with public remarks only) [BR-C1-03].

**Reject modal**
- Rejection reason * (select from seeded reasons) + remarks * [BR-O3-05]; warning text "Rejection is final. The applicant must submit a fresh application." → **Reject application** (danger).

**Approve modal**
- Summary + optional remarks to the applicant + optional internal remarks → **Approve**. On approve: status APPROVED, acknowledgement receipt generated and emailed, applicant can now book [BR-A8-01].

Every action: confirmation step [SOW O3], audit entry with user, time, IP [BR-O3-07], toast, and return to the queue with the next application suggested ("Open next: WAS/CRB/2026/000126").

### 8.5 Appointments `/officer/appointments`
Day view list (date picker, default today): slot time, applicant, application number, service, status. View only in this phase (attendance and fee recording come later).

---

## 9. Data, APIs and services

### 9.1 Data model (Prisma, main entities)
```
User(id, email unique, passwordHash, role[APPLICANT|OFFICER], status[INACTIVE|ACTIVE|LOCKED|DEACTIVATED],
     failedLogins, lockedUntil, mustChangePassword, lastLoginAt, lastLoginIp, passwordHistory json, createdAt)
ApplicantProfile(userId, firstName, surname, dob, passportNo unique, nationality, mobileCountryCode, mobile,
     altMobile, gender, placeOfBirth, countryOfBirth, occupation, fatherName, motherName, maritalStatus,
     spouseName, passportIssueDate, passportIssuePlace, passportExpiryDate, photoFileId, passportCopyFileId,
     currentAddress json, permanentAddressIndia json, completedAt)
ProfileChangeLog(id, userId, field, oldValue, newValue, at)
OfficerProfile(userId, missionId, fullName, designation, active)
Country(id, name, iso2, active)
Mission(id, countryId, code[e.g. WAS], name, type[EMBASSY|HIGH_COMMISSION|CONSULATE], city, address, timezone,
        workingDays int[], workingHours, phone, email, active)
Service(id, code[e.g. CRB], name, description, eligibility, active)
MissionService(id, missionId, serviceId, active, approvalLevels=1, feeAmount, feeCurrency, feeEffectiveFrom,
        instructions, formSchemaId, bookingWindowDays=30)
ServiceFormSchema(id, serviceId, version, schema json)          -- see 9.3
DocumentRequirement(id, missionServiceId, code, name, instruction, mandatory, maxSizeMb, allowedTypes[], minPages, maxPages, sortOrder)
Application(id, applicationNo unique, applicantId, missionId, serviceId, missionServiceId, status, currentVersion,
        assignedOfficerId, feeAmountAtSubmission, feeCurrency, submittedAt, decidedAt, createdAt, updatedAt, deletedAt)
ApplicationVersion(id, applicationId, versionNo, formData json, createdAt, submittedAt, objectionId?)
ApplicationDocument(id, applicationId, versionNo, requirementId, fileId, replacedInVersion?)
StoredFile(id, ownerUserId, originalName, storedName, mimeType, sizeBytes, sha256, pages, scanStatus, createdAt)
StatusHistory(id, applicationId, fromStatus, toStatus, actorUserId, actorRole, publicRemarks, internalRemarks, ip, at)
Objection(id, applicationId, round, officerId, remarks, internalRemarks, flaggedFields json, flaggedDocuments json, raisedAt, resolvedAt)
Decision(id, applicationId, type[APPROVED|REJECTED], reasonCode, remarks, internalRemarks, officerId, at)
Receipt(id, applicationId, type[ACKNOWLEDGEMENT|APPOINTMENT], fileId, qrToken unique, status[VALID|SUPERSEDED|CANCELLED], issuedAt)
SlotTemplate(id, missionId, weekday, startTime, endTime, slotMinutes, capacity)
SlotBlock(id, missionId, date, startTime?, endTime?, reason)        -- holidays/blocks
Appointment(id, applicationId, missionId, slotStart timestamptz, slotEnd, status[BOOKED|CANCELLED|RESCHEDULED], rescheduleCount, createdAt)
Notice(id, missionId nullable(=portal-wide), title, body, important, startsAt, expiresAt)
StandardRemark(id, category, text, active) · RejectionReason(id, code, text, active)
EmailLog(id, to, template, event, applicationId, status, attempts, lastError, sentAt)
AuditLog(id, userId, role, missionId, action, entity, entityId, oldValue json, newValue json, ip, userAgent, at)  -- insert-only
Captcha(id, answerHash, expiresAt, used) · OtpToken(id, userId, purpose[ACTIVATE|RESET], codeHash, expiresAt, usedAt)
Session(id, userId, refreshTokenHash, ip, userAgent, createdAt, lastSeenAt, revokedAt)
```
- Slot capacity is derived: count of BOOKED appointments per slotStart; booking uses `SELECT … FOR UPDATE` on a per-mission-slot row or a unique counter table to prevent overbooking.
- `AuditLog` table: revoke UPDATE/DELETE privileges for the app DB user [BR-S4-01].

### 9.2 Application number
Format `{MissionCode}/{ServiceCode}/{YYYY}/{6-digit running number}` e.g. `WAS/CRB/2026/000125`, running number per Mission+service+year, generated in a transaction, never reused [BR-A4-07].

### 9.3 Dynamic form schema
`ServiceFormSchema.schema` JSON drives both the React form and server validation:
```json
{
  "sections":[
    {"id":"child","title":"Child details","fields":[
      {"id":"childFirstName","label":"Child's first name and middle name (if any)","type":"text","required":true,"maxLength":60,"pattern":"name"},
      {"id":"childDob","label":"Date of birth","type":"date","required":true,"rules":["notFuture"]},
      {"id":"childGender","label":"Gender","type":"select","options":"gender","required":true}
    ]}
  ]
}
```
Field types: text, textarea (with maxLength counter), date, select (static options or named list: gender, country, nationality, indianState), radio, checkbox, email, phone. Rules: required, min/max length, pattern (named), notFuture, after:{fieldId}, requiredIf:{fieldId, equals}. The server validates submissions against the same schema (shared package).

### 9.4 API (REST, `/api/v1`, JSON, Zod-validated)
Auth: `POST /auth/captcha` · `POST /auth/register` · `POST /auth/activate` · `POST /auth/resend-activation` · `POST /auth/login` · `POST /auth/refresh` · `POST /auth/logout` · `POST /auth/forgot-password` · `POST /auth/reset-password` · `POST /auth/change-password` · `GET /me` · `GET /me/login-history`
Profile: `GET /profile` · `PUT /profile/passport` · `PUT /profile/personal` · `PUT /profile/contact` · `POST /profile/photo`
Masters (public): `GET /countries` · `GET /countries/:id/missions` · `GET /missions/:id` · `GET /missions/:id/services` · `GET /mission-services/:id` (info panel incl. documents, fee, form schema) · `GET /notices?missionId=` · `GET /public/track` (appNo + dob + captcha)
Applicant applications: `GET /applications?status=&q=&page=` · `POST /applications` (creates SAVED draft, returns number) · `GET /applications/:id` · `PUT /applications/:id/form` · `POST /applications/:id/documents` (multipart, requirementId) · `DELETE /applications/:id/documents/:docId` · `POST /applications/:id/submit` · `POST /applications/:id/resubmit` · `DELETE /applications/:id` (draft only) · `GET /applications/:id/history` · `GET /applications/:id/pdf` · `GET /dashboard/summary` · `GET /dashboard/action-items`
Booking: `GET /missions/:id/availability?from=&to=` · `POST /applications/:id/appointment` · `PUT /applications/:id/appointment` (reschedule) · `DELETE /applications/:id/appointment`
Receipts: `GET /receipts` · `GET /receipts/:id/download` · `GET /verify/:token` (public)
Files: `GET /files/:id` (authorised streaming; officers only for their Mission's applications)
Officer: `GET /officer/dashboard` · `GET /officer/applications?tab=&q=` · `GET /officer/applications/:id` (also sets UNDER_SCRUTINY) · `GET /officer/applications/:id/versions/:v` · `POST /officer/applications/:id/objection` · `POST /officer/applications/:id/approve` · `POST /officer/applications/:id/reject` · `POST /officer/applications/:id/notes` · `GET /officer/appointments?date=` · `GET /officer/standard-remarks` · `GET /officer/rejection-reasons`

All mutating endpoints: role guard + ownership/Mission guard, CSRF protection (double-submit token), rate limiting on auth endpoints, audit log entry.

### 9.5 Emails (Mailpit in dev) [SOW 7.7]
Templates stored in DB with placeholders `{{name}} {{applicationNo}} {{service}} {{mission}} {{status}} {{remarks}} {{link}}`. Sent within a minute, retried 3 times, logged [BR-C1-01, BR-C1-02]. Plain, accessible HTML + text version, MEA logo header, footer "This is an automated message from eSeva. Do not reply."

| Event | Applicant | Officer |
|---|---|---|
| Activation code / reset link / password changed / account locked | ✓ | |
| Submitted to Mission | ✓ | ✓ (new assignment) |
| Objection raised (public remarks only) | ✓ | ✓ (copy) |
| Resubmitted | ✓ | ✓ |
| Approved (acknowledgement receipt attached) | ✓ | ✓ |
| Rejected (reason + remarks) | ✓ | ✓ |
| Appointment booked / rescheduled / cancelled (receipt attached) | ✓ | ✓ |
| Draft expiry reminder (7 days before auto-delete at 30 days) [BR-A4-08] | ✓ | |

---

## 10. Service content (seed exactly as below)

### 10.1 Certificate of Registration of Birth (code CRB) – form schema
Taken from the current portal form.

**Child details**
| Field | Type | Rules |
|---|---|---|
| Child's first name + middle name (if applicable) * | text | name pattern, ≤ 60 |
| Child's surname | text | name pattern, ≤ 40 |
| Date of birth * | date | not in future |
| Place of birth * | text | ≤ 60 |
| Gender * | select | Male / Female / Transgender |
| Country of birth * | select (countries) | |
| Nationality * | select (nationalities) | |
| MHA registration number * | text | alphanumeric and `/ -`, ≤ 30; hint "Number from the application filled on the MHA website" |

**Father's details**
| Field | Type | Rules |
|---|---|---|
| Father's full name * | text | name pattern |
| Rank and profession of father * | text | ≤ 60 |
| Nationality of father * | select | |
| Passport number * | text | passport pattern |
| Passport issue date * | date | past |
| Passport issue place * | text | |
| Passport expiry date * | date | after issue date |

**Mother's details** – same 6 passport/nationality fields: Mother's full name *, Nationality of mother *, Passport number *, Passport issue date *, Passport issue place *, Passport expiry date *.

**Address details**
| Field | Type | Rules |
|---|---|---|
| Present address * | textarea | ≤ 100 chars, counter |
| Permanent address in India * | textarea | ≤ 100 chars, counter |
| Remarks / reason | textarea | optional, ≤ 250 |

"I am the father / I am the mother / Neither" pre-fill control sits above Father's details.

### 10.2 Document checklist – CRB at Washington
| # | Document | Instruction | Mandatory |
|---|---|---|---|
| 1 | Birth certificate copy of child | For verification of date of birth | Yes |
| 2 | Mother's passport | Copy of the bio-data and last pages | Yes |
| 3 | Father's passport | Copy of the bio-data and last pages | Yes |
| 4 | Valid visa status | Current visa / residence permit of parents | Yes |
| 5 | Application form copy filled on MHA website | Printout of the online MHA form | Yes |
| 6 | Proof of occupation / residence | e.g. employment letter, lease, utility bill | Yes |
| 7 | Original birth certificate | Scan of the original local birth certificate | Yes |
| 8 | Miscellaneous service form with one passport-size photograph | Signed form with photo pasted | Yes |
| 9 | MHA application form 1 | Signed Form 1 | Yes |
| 10 | Miscellaneous form | Signed miscellaneous form | Yes |
| 11 | Other supporting documents | Merge into one PDF | No |

Each: PDF/JPG/PNG, max 2 MB [CONFIG]. Fee: USD 20 [CONFIG / placeholder]. Approval: single-level.

### 10.3 Other services at Washington (placeholders for this phase)
- **Certificate of Registration of Birth (Duplicate)** – code `DRB`: fields: original registration number *, child's name *, date of birth *, reason for duplicate * (select: Lost / Damaged / Other) + remarks; documents: copy of original certificate (optional), applicant's passport *, police report if lost (optional). Fee USD 20.
- **Certificate of Registration of Death** – code `CRD`: deceased's full name *, date of death *, place of death *, cause of death (optional), deceased's passport number *, informant's relationship *, address in India *; documents: local death certificate *, deceased's passport *, informant's passport *, miscellaneous service form *. Fee USD 20.
Mark both in `DECISIONS.md` as "to be confirmed with MEA".

---

## 11. Seed data (`npm run seed`)

- **Countries & Missions:** USA – Washington (Embassy, code WAS, timezone America/New_York, address "2107 Massachusetts Ave NW, Washington, DC 20008" [placeholder], hours Mon–Fri 09:30–12:30), New York (Consulate, NYC), San Francisco (SFO), Chicago (CHI), Houston (HOU), Atlanta (ATL), Seattle (SEA). United Kingdom – London (High Commission, LON), Birmingham (BHM), Edinburgh (EDI), Manchester (MAN). Add 3–4 more countries from the current portal list (e.g. Germany – Berlin, Hamburg, Frankfurt; UAE – Abu Dhabi) so dropdowns are realistic.
- **Services:** CRB, DRB, CRD mapped to Washington (all three), and CRB to every other seeded Mission.
- **Slot templates for Washington:** Mon–Fri, 09:30–12:30, 30-minute slots, capacity 5 each; block 25 Dec 2026 and 1 Jan 2027 (holidays).
- **Officers:** `officer.was1@mea.test` (Rahul Sharma, Consular Officer, Washington) and `officer.was2@mea.test` (Anita Verma, Consular Officer, Washington); `officer.lon1@mea.test` (London). Password `Officer@123`, `mustChangePassword=true` (set false with `SEED_DEMO=true` for quick demos).
- **Demo applicant (optional with `SEED_DEMO=true`):** `applicant.demo@mea.test` / `Applicant@123`, profile complete, with sample applications in each status so the dashboard looks like the reference.
- **Notices:** the four Washington notices from the dashboard design + one portal-wide notice.
- **Standard remarks:** Passport copy not clear · Document not signed · Photograph not as per specification · Address proof missing · MHA registration number does not match · Visa status document expired · Wrong document uploaded in this slot.
- **Rejection reasons:** Ineligible for the service · Documents found not genuine · Duplicate application · Applicant request · Other (specify in remarks).
- **Email templates:** one per event in 9.5.

---

## 12. Non-functional requirements

### Security [SOW 7.13]
- OWASP Top 10: parameterised queries (Prisma), output encoding, CSRF tokens, strict CORS, Helmet headers (CSP without `unsafe-inline` scripts), HTTPS-only cookies (`Secure`, `HttpOnly`, `SameSite=Strict`).
- bcrypt (cost 12) passwords; password history of 3; lockout after 5 failures for 30 min [BR-A1-06].
- RBAC at API level; officers see only their Mission's assigned applications; applicants only their own.
- Files stored outside the web root with random names; served only through authorised endpoints; MIME sniffing; size limits; malware scan hook.
- Passport numbers masked (last 4 visible) in officer lists and emails.
- Captcha on login, register, forgot password, resend activation and public tracker [BR-C2-05].
- Rate limiting: auth endpoints 10/min/IP; tracker 5/min/IP.
- Audit every significant action (logins, failed logins, all workflow actions, document uploads, receipt downloads) [S4].
- Logout and session expiry revoke the refresh token; back button must not show protected pages (no-store cache headers) [BR-C2-04].

### Privacy (DPDP Act 2023)
Consent checkbox at registration with link to Privacy Policy; collect only fields listed; retention values [CONFIG].

### Accessibility checklist (must pass before each phase is "done")
- [ ] Skip link first in tab order; landmarks present; one H1 per page; logical heading order.
- [ ] All controls reachable and operable by keyboard; visible focus ring everywhere; no keyboard traps (modals trap focus intentionally and release on close).
- [ ] Every input has a visible label; errors linked with `aria-describedby`; error summary on submit.
- [ ] Contrast ≥ 4.5:1 text, ≥ 3:1 UI components (check chips, buttons, focus ring).
- [ ] Status always shown as text (chips, cards, calendar days).
- [ ] Images/icons: decorative `aria-hidden`, meaningful ones labelled; logo alt text as specified.
- [ ] Captcha has audio alternative and refresh.
- [ ] Text resize to 200% without loss of content; A-/A/A+ works; high-contrast mode works.
- [ ] Timeout warning modal before session expiry.
- [ ] Hindi strings wrapped in `lang="hi"`.
- [ ] Playwright + axe: 0 serious/critical violations on every route.

### DBIM / GIGW checklist
- [ ] Tricolour strip, State Emblem lockup (black on white), Government of India / Ministry identity in header.
- [ ] Only the Blue colour group + functional palette used; gradients only between two blues; icons only key blue or white.
- [ ] Footer in key colour with policy links, Web Information Manager, last updated date, National Portal link.
- [ ] Noto Sans everywhere; body ≥ 15px.
- [ ] Every policy page from the footer exists (static content placeholders allowed, marked "[Content to be provided by MEA]").

### Performance & quality
- Page load < 3 s and API < 2 s under normal load (local) [SOW 7.15].
- Latest Chrome, Edge, Firefox, Safari.
- Unit tests for workflow transitions, application-number generation, slot booking concurrency, validation schemas. E2E tests for the demo script in section 13.

---

## 13. End-to-end demo script (acceptance test – automate with Playwright)

1. Open `/`. Landing page shows header, hero with Register/Login, How it works, Find your Mission, FAQs, footer. Use **Find your Mission**: USA → Washington → shows 3 services.
2. Click **Register**. Fill all fields (nationality INDIA, valid US mobile), solve captcha, accept terms, submit.
3. Mailpit shows "Activate your eSeva account" with a 6-digit code.
4. Enter the code on `/activate` → "Account activated".
5. Log in → redirected to **Complete your profile**.
6. Complete Passport, Personal and Contact & address steps → land on the **Dashboard** (empty state "Start your first application").
7. Click **Apply for a Service** → Step 1: Country **USA**, Mission **Embassy of India, Washington**, Service **Certificate of Registration of Birth** → info panel shows documents, fee USD 20, single-level approval → Continue.
8. Step 2: choose "I am the father" (father fields pre-fill), complete child, mother and address fields → **Save & continue** → application number `WAS/CRB/2026/000001` shown, status SAVED.
9. Step 3: upload 10 mandatory documents (PDF/JPG), try a 3 MB file → rejected with message; try an `.exe` renamed `.pdf` → rejected.
10. Step 4: review, tick declaration, **Submit to Mission** → confirm.
11. Step 5 shows success. Dashboard now shows Total 1, Under Process 1; recent applications table shows Submitted on = today, status **Assigned**. Mailpit: confirmation to applicant, assignment to officer.
12. Log out. Log in as `officer.was1@mea.test` (or was2, whichever was assigned) → officer dashboard shows New 1.
13. Open the application → status becomes **Under scrutiny**; details on the left, PDF viewer on the right shows each document.
14. **Raise objection**: pick standard remark "Passport copy not clear", flag "Mother's passport" document, add internal note → Send. Status **With applicant**.
15. Approve/Reject buttons are now disabled with reason "Waiting for the applicant's response".
16. Mailpit: objection email to applicant contains the public remark, not the internal note.
17. Log in as applicant → dashboard Objected card = 1 with ACTION NEEDED, Action required shows **Respond**.
18. Click **Respond** → yellow objection panel shows remark; Mother's passport card highlighted. Try **Resubmit** without changes → blocked.
19. Replace Mother's passport → Review → declaration → **Resubmit to Mission**. Status **Resubmitted**; timeline shows both rounds.
20. Log in as the same officer → Resubmitted card = 1 (highlighted). Open it → "Version 2 of 2", Mother's passport marked **Replaced**; compare view works.
21. **Approve** → status **Approved**; acknowledgement receipt generated; Mailpit email has PDF attached.
22. Log in as applicant → Action required shows **Book appointment**. Open booking: calendar for 30 days, 25 Dec shown Closed, slots show seats left in EST.
23. Book a slot → status **Appointment booked**; appointment receipt PDF with QR downloadable from Receipts & Downloads; email received.
24. Open the QR link `/verify/{token}` in a private window → shows masked name, status, Mission only.
25. Run a second applicant through to approval and simulate two simultaneous bookings for the last seat of one slot (API test) → only one succeeds.
26. **Reject path:** a third application → officer rejects with reason + remarks → applicant sees Rejected (red chip), no further actions allowed.

---

## 14. Build phases for Claude Code

| Phase | Deliver | Done when |
|---|---|---|
| 0 Setup | Monorepo, docker-compose (Postgres, Mailpit), Prisma schema, seed, tokens.css, shell components (GovStrip, UtilityBar, AppHeader, Sidebar, AppFooter, Button, FormField, StatusChip, StatusCard, Modal, Toast, Table, Stepper) + a `/styleguide` route | Styleguide matches the dashboard reference; axe passes |
| 1 Landing & auth | Landing page, register, activate, login, forgot/reset password, captcha, lockout, session timeout modal, change password | Demo steps 1–5 |
| 2 Profile & dashboard | Complete profile, My Profile, applicant dashboard (with empty state) | Step 6; dashboard matches reference with demo seed |
| 3 Apply & submit | Masters API, wizard steps 1–5, dynamic forms, document upload, drafts, submit, auto-assignment, emails, My Applications, detail page | Steps 7–11 |
| 4 Officer review | Officer dashboard, queue, review screen with viewer, objection/approve/reject modals, audit | Steps 12–16, 26 |
| 5 Objection loop | Respond flow, versions, compare view, resubmission rules | Steps 17–21 |
| 6 Booking & receipts | Availability, booking with concurrency control, reschedule/cancel, receipts PDF + QR, verify page, Receipts page | Steps 22–25 |
| 7 Hardening | Full a11y + DBIM/GIGW checklists, security headers, rate limits, responsive pass (tablet & mobile), Playwright suite green | All checklists ticked |

---

## 15. Open items to confirm with MEA (do not block the build)

1. Official DBIM Blue key/main colour values (verify #162F6A / #214AAB against DBIM Figure 1).
2. MEA acknowledgement receipt sample format [BR-A8-02].
3. Fees per Mission/service and currency.
4. Final document checklists and mandatory flags per Mission/service; upload size limit (current portal 200 KB vs proposed 2 MB).
5. Form fields for Duplicate Birth and Death registration.
6. Whether minors can register themselves.
7. Web Information Manager name and contact; policy page content.
8. Email service (NIC SMTP) details for production.
