# eSeva Portal – Applicant Dashboard: Design Spec for Claude Code

Use this file together with `eseva-applicant-dashboard.html` (the approved visual reference) and `mea-logo.png`.

## How to use with Claude Code

Put all three files in the project root and give Claude Code this prompt:

> Build the Applicant Dashboard of the eSeva portal in React (Vite + TypeScript) exactly as shown in `eseva-applicant-dashboard.html`, following `DESIGN_SPEC.md`. Break it into the components listed in section 6, use the design tokens in section 2 as CSS variables, and keep every accessibility rule in section 5. Use the sample data in section 7 as mock API data.

Stack: React + TypeScript on the frontend, Node.js (NestJS) + PostgreSQL on the backend.

---

## 1. Standards this screen follows

- **DBIM (Digital Brand Identity Manual, v3):** one primary colour group (Blue), functional palette, Noto Sans, State Emblem lockup, footer in the key colour.
- **GIGW 3.0:** Government identity header, accessibility bar, policy links in the footer, Web Information Manager, National Portal link, last updated date.
- **WCAG 2.1 AA:** contrast ≥ 4.5:1 for text, status never shown by colour alone, visible keyboard focus, semantic landmarks, screen-reader labels.

> ⚠️ The two DBIM Blue values (#162F6A key, #214AAB main) come from an unofficial source. Verify them against Figure 1 of the DBIM PDF before release. Every other colour is from the DBIM functional palette.

---

## 2. Design tokens

```css
:root {
  /* DBIM primary colour group: Blue */
  --blue-key: #162F6A;      /* darkest shade: sidebar top, footer, headings accents, icons */
  --blue-main: #214AAB;     /* buttons, links, table header, sidebar bottom */
  --blue-tint-border: #DCE4F3;
  --blue-tint-bg: #FAFBFE;  /* action item boxes */
  --blue-tint-soft: #E9EEF8;/* icon tiles, IMPORTANT tag */
  --blue-line: #BFCDEF;     /* line under header */
  --workspace-bg: #F9FAFD;  /* area behind panels (tint of the blue group) */
  --card-gradient: linear-gradient(135deg, #162F6A 0%, #214AAB 100%);

  /* DBIM functional palette */
  --inclusive-white: #FFFFFF;   /* page and panel background */
  --linen: #EBEAEA;             /* panel borders, dividers */
  --text: #150202;              /* Deep Earthy Brown – body text */
  --text-muted: #606060;        /* Grey 03 */
  --grey-01: #C6C6C6;
  --grey-02: #8E8E8E;

  /* DBIM status colours */
  --success: #198754;  --success-bg: #D1E7DD; --success-text: #0F5132;
  --warning: #FFC107;  --warning-bg: #FFF3CD; --warning-text: #664D03;
  --error:   #DC3545;  --error-bg:   #F8D7DA; --error-text:   #842029;
  --info:    #0D6EFD;  --info-bg:    #CFE2FF; --info-text:    #084298;

  /* Focus ring (WCAG 2.4.7) */
  --focus-outline: 3px solid #150202;
  --focus-halo: 0 0 0 5px #BFCDEF;

  /* Type */
  --font: 'Noto Sans', system-ui, sans-serif;
  --font-hi: 'Noto Sans Devanagari', 'Noto Sans', sans-serif;

  /* Shape */
  --radius-card: 12px;
  --radius-control: 8px;
}
```

Type scale: H1 26px/700 · H2 18px/700 · body 15px · small 13–14px · card number 36px/700. Never below 12px.

---

## 3. Layout (desktop ≥ 1280px)

```
┌ Tricolour strip (5px: #FF9933 / #FFFFFF / #138808)
├ Utility bar (--blue-key): भारत सरकार | Government of India ........ Skip to main content | Screen Reader Access | A- A A+ | High contrast | English हिंदी
├ Header (white, 4px bottom line --blue-line): MEA logo | Consular Services / SEWA ........ Search | Avatar + name ▾
├──────────────┬───────────────────────────────────────────────────────────────
│ Sidebar 250px│ Main (--workspace-bg, padding 22px 28px, gap 20px)
│ gradient     │  Breadcrumb: Home › Dashboard
│ key → main   │  H1 "Good evening, {firstName}" + Last login line      [+ Apply for a Service]
│              │  5 status cards (grid 5 cols, gap 16px)
│ Dashboard ●  │  ┌ Action required (2fr) ────────────┐ ┌ Mission notices (1fr) ┐
│ My Profile   │  │ 3 action items + Application      │ │ 4 dated notices        │
│ Apply…       │  │ journey bar                       │ │ View all notices       │
│ My Apps (1)  │  └───────────────────────────────────┘ └────────────────────────┘
│ Appointments │  ┌ My recent applications (full width table) ─────────────────┐
│ Receipts     │  └────────────────────────────────────────────────────────────┘
│ Help & FAQs  │
│ Logout       │
│ [Tech support box at bottom]
├──────────────┴───────────────────────────────────────────────────────────────
└ Footer (--blue-key): policy links row / content owner + Web Information Manager / Last updated + National Portal of India + Hosted on NGC
```

Responsive (to be built in development):
- < 1024px: sidebar collapses to a hamburger drawer; status cards wrap to 3 + 2.
- < 640px: cards stack 2 per row then 1; Action required and Mission notices stack; table scrolls horizontally inside its box (or switches to stacked cards).

---

## 4. Components and their rules

### 4.1 Status cards (5)
| Card | Icon (white, filled, 34px) | Sub-text |
|---|---|---|
| Total Applications | Folder | Submitted to Missions |
| Under Process | Hourglass | {n}% of total |
| Approved | Shield with tick | {n}% of total |
| Objected | Warning triangle | Needs your action |
| Rejected | Cross in circle | {n}% of total |

- All cards: `background: var(--card-gradient)`, white text, radius 12, padding 18, a progress bar (6px, white on 30% white track).
- **Objected** additionally gets `outline: 3px solid var(--warning); outline-offset: 2px;` and a white “ACTION NEEDED” pill when count > 0.
- Each card is a link to My Applications filtered by that status.
- Counts follow SOW BR-A3-03/04: Total excludes unsubmitted; Under Process = submitted, assigned, under scrutiny, resubmitted, pending Mission Admin approval.

### 4.2 Action required
- Lists items needing the applicant: objection to respond to, approved application to book, draft to submit, passport expiring within 6 months.
- Item box: `--blue-tint-bg` background, `--blue-tint-border` border, 40px icon tile in `--blue-key` with white icon, title (600), one-line detail, action button on the right.
- Buttons: primary = solid `--blue-main`; secondary (e.g. Update) = white with `--blue-main` 1.5px border. Every button has an `aria-label` naming the application.
- Once an appointment is booked, the booking item is replaced by the booked date/time and a **Download receipt** button.
- **Application journey** below the items: 7 steps (Submitted, Assigned, Scrutiny, Objection/Approved, Approved, Appointment, Completed). Done = `--success` bar + “✓” label; current objection = `--warning` bar + “!” label in `--warning-text`; pending = `--grey-01`. Current step has `aria-current="step"`.

### 4.3 Mission notices
- Header with announcement icon tile and Mission name.
- Each notice: date block (month in white on `--blue-key`, day large), bold title, optional `IMPORTANT` tag, 2-line description, hidden “Posted {date}” for screen readers.
- Footer link “View all notices”. Notices come from SOW feature F11 (Mission Notice Board); expired notices disappear automatically.

### 4.4 My recent applications (table)
Columns: Application No. (link, `<th scope="row">`) · Service · Submitted on · Last updated · Status.
- Header row: `--blue-main` background, white text.
- Not-submitted drafts show “—” with `aria-label="Not submitted yet"` in Submitted on.
- Status chip mapping (text always visible):

| Status | Chip |
|---|---|
| Saved, not submitted | `--linen` bg, `--text-muted` text |
| Submitted / Assigned / Under scrutiny / Resubmitted / Recommended | `--info-bg` bg, `--info-text` text |
| Objection raised | “! Objection raised”, `--warning-bg` bg, `--warning-text` text, 1.5px `--warning` border |
| Approved / Appointment booked / Fee paid / Completed | `--success-bg` bg, `--success-text` text |
| Rejected | `--error-bg` bg, `--error-text` text |

### 4.5 Header, sidebar, footer
- Logo: `mea-logo.png` (State Emblem in black on white, per DBIM), height 58px, alt “State Emblem of India – Ministry of External Affairs, Government of India”.
- Sidebar: `linear-gradient(180deg, var(--blue-key), var(--blue-main))`; active item white pill with `--blue-key` text and `aria-current="page"`; badges for counts.
- Footer: background `--blue-key`; links Website Policies, Terms of Use, Privacy Policy, Copyright Policy, Hyperlinking Policy, Accessibility Statement, Help, Sitemap, Feedback, Contact Us; Web Information Manager placeholder `[NAME, DESIGNATION] · [EMAIL]` to be supplied by MEA.

---

## 5. Accessibility rules (must keep)

1. Landmarks: `<header>`, `<nav aria-label="Main menu">`, `<main id="main">`, `<nav aria-label="Breadcrumb">`, `<footer>`.
2. “Skip to main content” is the first focusable element.
3. Every interactive element is a real `<a>`, `<button>` or `<input>` with a visible label or `aria-label`.
4. Visible focus on every focusable element: `outline: var(--focus-outline); outline-offset: 2px; box-shadow: var(--focus-halo);` (use `:focus-visible`).
5. Decorative icons have `aria-hidden="true"`; meaning always comes from text.
6. Hindi text wrapped with `lang="hi"`.
7. Text resize (A-/A/A+) scales the root font size; High contrast toggles a high-contrast theme class.
8. Table has a `<caption>` (visually hidden) and proper `scope` attributes.
9. Session timeout (SOW BR-C2-02): show a modal 2 minutes before the 15-minute timeout with a “Stay logged in” button (not shown on the static design).

---

## 6. Suggested React components

```
src/
  layout/  GovStrip, UtilityBar, AppHeader, Sidebar, AppFooter, DashboardLayout
  dashboard/
    Greeting            (name, last login)
    StatusCards         (StatusCard × 5)
    ActionRequired      (ActionItem, ApplicationJourney)
    MissionNotices      (NoticeItem)
    RecentApplications  (ApplicationsTable, StatusChip)
  ui/  Button, Badge, StatusChip, IconTile, VisuallyHidden
  theme/tokens.css
```

API calls (mock first):
- `GET /api/applicant/dashboard/summary` → counts per status
- `GET /api/applicant/action-items`
- `GET /api/missions/{missionId}/notices?active=true`
- `GET /api/applicant/applications?limit=4&sort=updatedAt:desc`
- `GET /api/me` → name, last login time

---

## 7. Sample data (mock)

```json
{
  "user": { "firstName": "Bharat", "fullName": "Bharat Kalia", "lastLogin": "2026-12-15T18:40:00+05:30" },
  "summary": { "total": 6, "underProcess": 2, "approved": 2, "objected": 1, "rejected": 1 },
  "actionItems": [
    { "type": "OBJECTION", "applicationNo": "WAS/CRB/2026/000124", "service": "Certificate of Registration of Birth", "mission": "Washington", "remark": "Mother's passport copy is not clear" },
    { "type": "BOOK_APPOINTMENT", "applicationNo": "WAS/CRD/2026/000098", "service": "Registration of Death", "mission": "Embassy of India, Washington", "hours": "Mon–Fri 09:30–12:30" },
    { "type": "PASSPORT_EXPIRY", "expiryDate": "2027-03-10" }
  ],
  "journey": { "applicationNo": "WAS/CRB/2026/000124", "steps": [
    { "label": "Submitted", "date": "2026-12-02", "state": "done" },
    { "label": "Assigned", "date": "2026-12-03", "state": "done" },
    { "label": "Scrutiny", "date": "2026-12-05", "state": "done" },
    { "label": "Objection", "date": "2026-12-08", "state": "current-warning" },
    { "label": "Approved", "state": "pending" },
    { "label": "Appointment", "state": "pending" },
    { "label": "Completed", "state": "pending" }
  ]},
  "notices": [
    { "date": "2026-12-12", "title": "Holiday closure", "important": true, "text": "Consular wing closed on 25 Dec 2026. Appointments resume on 26 Dec." },
    { "date": "2026-12-02", "title": "Original documents required", "text": "Carry originals of all uploaded documents to your appointment." },
    { "date": "2026-11-24", "title": "Revised visiting hours", "text": "Consular counters now open 09:30–12:30, Monday to Friday." },
    { "date": "2026-11-10", "title": "Fee payment at counter", "text": "Service fees are paid at the consulate during your visit, after approval." }
  ],
  "recentApplications": [
    { "applicationNo": "WAS/CRB/2026/000124", "service": "Registration of Birth", "submittedOn": "2026-12-02", "updatedOn": "2026-12-08", "status": "OBJECTION_RAISED" },
    { "applicationNo": "WAS/CRD/2026/000098", "service": "Registration of Death", "submittedOn": "2026-11-28", "updatedOn": "2026-12-06", "status": "APPROVED" },
    { "applicationNo": "WAS/CRB/2026/000087", "service": "Birth Certificate (Duplicate)", "submittedOn": "2026-12-01", "updatedOn": "2026-12-04", "status": "UNDER_SCRUTINY" },
    { "applicationNo": "WAS/CRB/2026/000061", "service": "Registration of Birth", "submittedOn": null, "updatedOn": "2026-11-21", "status": "SAVED" }
  ]
}
```

Application number format (SOW BR-A4-07): `MissionCode/ServiceCode/Year/RunningNumber`.
