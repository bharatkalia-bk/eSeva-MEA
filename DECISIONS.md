# Decisions log

Choices made where the PRD was silent or had to be adapted (PRD §0.6). Newest last.

| # | Date | Decision | Why / rule |
|---|---|---|---|
| D1 | 2026-12-17 | **Hosting is Vercel**, not NGC. Web is a static Vite build; the NestJS API runs as one Vercel serverless function (`api/index.js` → `apps/api/dist/serverless.js`), region `bom1` (Mumbai). | Client decision. The footer still says "Hosted on National Government Cloud (NGC)" as the GIGW target; correct it if the demo stays on Vercel. |
| D2 | 2026-12-17 | **Database: Neon PostgreSQL** (via Vercel Marketplace) in the cloud; `docker-compose.yml` kept for anyone running Postgres locally. | Vercel has no built-in Postgres; Neon is Postgres 16-compatible. |
| D3 | 2026-12-17 | **File storage: Vercel Blob (private)** behind the `StorageService` interface; local disk in development. | Vercel functions have no persistent disk (PRD §3 already asks for a swappable StorageService). |
| D4 | 2026-12-17 | **Email: Mailpit locally, SMTP provider in production** (NIC SMTP when available). | PRD §3 / open item 8. |
| D5 | 2026-12-17 | **Malware scan is a stub** that records `scanStatus = SKIPPED`. | ClamAV cannot run on Vercel; PRD allows a stub [BR-A4-04]. |
| D6 | 2026-12-17 | **Node.js 22+** (built and tested on Node 26 LTS) instead of Node 20. | Node 20 reached end of life in April 2026. |
| D7 | 2026-12-17 | **Prisma 7** with the `prisma-client` generator and the `pg` driver adapter (no Rust engine). | Current Prisma; smaller serverless bundle. |
| D8 | 2026-12-17 | **Demo safeguards**: "Demo build – not the official eSeva portal" banner, `noindex` meta + `X-Robots-Tag` header. | The site shows the State Emblem and asks for passport data; a public demo URL must not be mistaken for the real portal. |
| D9 | 2026-12-17 | **Application number counter** stored in an `ApplicationCounter` table (Mission + service + year), incremented in a transaction. | [BR-A4-07]: never reused. |
| D10 | 2026-12-17 | **Slot capacity** enforced with a `SlotCounter` row per Mission slot, locked with `SELECT … FOR UPDATE`. | [BR-A9-04]; PRD §9.1 offers this option. |
| D11 | 2026-12-17 | **Seeded mission list**: USA, UK, Germany, UAE and Canada Missions with placeholder addresses. | PRD §11 asks for 3–4 extra countries. Addresses other than Washington are placeholders. |
| D12 | 2026-12-17 | **Services DRB and CRD**: fields and documents seeded as in PRD §10.3 – **to be confirmed with MEA**. | PRD §10.3. |
| D13 | 2026-12-17 | **Fee USD 20** for every Mission–service is a placeholder. | PRD §15 open item 3. |
| D14 | 2026-12-17 | **Disabled buttons stay focusable** (`aria-disabled`) with the reason read out, instead of the HTML `disabled` attribute. | Lets keyboard and screen-reader users discover why an action is unavailable (PRD §8.4 tooltip). |
| D15 | 2026-12-17 | **Sidebar becomes a drawer below 1280px** (menu button with `aria-expanded`). | PRD §4.4. |
| D16 | 2026-12-17 | **Local Postgres without Docker**: `npm run db:local -w @eseva/api` runs PostgreSQL 16 from the `embedded-postgres` binaries. Set `LOCAL_PG_HOME` to a short folder when the project path is long (Postgres tools fail beyond Windows' 260-character path limit). | Docker is not installed on the build machine; `docker-compose.yml` stays for those who use it. |
| D17 | 2026-12-17 | **Test outbox instead of Mailpit on Vercel**: with `MAIL_TRANSPORT=outbox` emails are only recorded in `EmailLog`; `/dev/outbox` shows them when `ENABLE_DEV_OUTBOX=true`. Off by default in production. | Mailpit cannot run on Vercel; testers still need activation codes. Never enable the outbox on a public production site. |
| D18 | 2026-12-17 | **Audio captcha reads the characters with the browser's speech engine**, fetched once per captcha from a rate-limited endpoint. ⚠ **Replace before production** with a server-generated audio clip or NIC's captcha service – a text answer is weaker than the image. | WCAG needs an audio alternative (PRD §4.3); no TTS service is available yet. |
| D19 | 2026-12-17 | **Rate limits are a small in-house guard**, in memory per function instance (auth 10/min/IP, tracker 5/min/IP, default 120/min). `@nestjs/throttler` was dropped: it is CommonJS and cannot load ESM-only NestJS 12 on Vercel. ⚠ For production use a shared store (e.g. Upstash Redis) or Vercel Firewall rate-limit rules. | Serverless instances do not share memory. |
| D20 | 2026-12-17 | **Public tracker is `POST /public/track`**, not GET. | The applicant's date of birth must never appear in a URL (logs, history). |
| D21 | 2026-12-17 | **Every form has `method="post"`** as a fallback. | If a form is submitted before the page's scripts load, the browser would otherwise send the fields – including passwords – in the URL. |
| D22 | 2026-12-17 | **"Last login" shows the previous successful login**, not the current one. | Lets users spot logins that were not theirs. |
| D23 | 2026-12-17 | **Audit log is insert-only through a database trigger** (blocks UPDATE, DELETE, TRUNCATE for every role) rather than REVOKE. | On Neon the app role owns its tables, and an owner can re-grant itself privileges [BR-S4-01]. |
| D24 | 2026-12-17 | **Sessions**: 15-minute JWT access cookie + refresh token rotated on every use and tied to a `Session` row; reuse of an old refresh token ends the session; 15 idle minutes end it on the server too. Cookies are `HttpOnly`, `SameSite=Strict`, `Secure` on Vercel. CSRF uses a double-submit token. | PRD §3, §12; BR-C2-01/04. |
| D25 | 2026-12-17 | **Registration says when an email or passport is already registered**, as BR-A1-01/02 require; forgot-password and resend-code always give the same answer. | Follows the SOW rules; the other flows avoid account enumeration. |
| D29 | 2026-12-17 | **Optional profile uploads (passport copy, photograph) are deferred to Phase 3**, when document storage is built; both are optional in this phase (PRD §7.6). | Avoids building file storage twice. |
| D30 | 2026-12-17 | **Dashboard "Action required" also lists unsubmitted drafts** ("Submit to Mission", with days left before deletion) and a booked appointment with "Download receipt" when one exists; the sidebar badge counts applications with an objection or waiting to be booked. | PRD §7.7 rules; the reference design shows only three items because its demo data had no draft. |
| D32 | 2026-12-17 | **Uploaded files are stored in the database (FileBlob table) on Vercel** in this phase, behind `StorageService`; local disk in development. Supersedes D3 for now. | Works with the Neon database already connected – no extra service or account. Switch to Vercel Blob / S3 / NGC storage before real volumes (Neon free tier: 1 GB). |
| D33 | 2026-12-17 | **Uploads**: multipart, 4 MB transport limit (Vercel's request limit is 4.5 MB) and the per-document limit (2 MB) checked from the real bytes; JPG/PNG are converted to a one-page A4 PDF; blank, broken or password-protected PDFs are refused [BR-A4-02/03, F7]. | PRD §7.8 step 3. |
| D34 | 2026-12-17 | **Draft clean-up is a daily Vercel Cron** (`/api/v1/cron/drafts`, 03:17 UTC) protected by `CRON_SECRET`: reminder email 7 days before, soft delete after 30 days without changes [BR-A4-08]. | Vercel crons run on production deployments only. |
| D35 | 2026-12-17 | **Auto-assignment picks the active officer of the Mission with the fewest pending applications** (Assigned, Under scrutiny, Resubmitted); ties go to the officer with fewer assignments overall. If no officer is active the application stays Submitted and a warning is logged. | PRD §5 round-robin by lowest pending count. |
| D36 | 2026-12-17 | **Application numbers are allocated when the form is first saved**, through an atomic upsert on the counter row; numbers of deleted drafts are not reused [BR-A4-07]. | PRD §7.8, §9.2. |
| D31 | 2026-12-17 | **The application journey shows an "Objection" step only when an objection was raised**, and "Rejected" in place of "Approved" for rejected applications. | Keeps the bar truthful for applications that never had an objection (DESIGN_SPEC §4.2). |
| D37 | 2026-12-17 | **The officer document viewer uses pdf.js, loaded only on the review screen** (separate 461 KB file), with page, zoom, fit-width, rotate and keyboard shortcuts. Uploaded photos are already converted to PDF, so one viewer covers every document. | PRD §8.4 [SOW O3]; keeps the applicant bundle unchanged. |
| D38 | 2026-12-17 | **Every officer decision has a confirm step inside its dialog**, and a decision that is not allowed shows its reason on the bar and on the button (still focusable). After a decision the officer returns to the queue with "Open next" for the next item. | PRD §8.4, BR-O3-06. |
| D39 | 2026-12-17 | **The acknowledgement receipt follows PRD §7.13 until MEA's sample arrives**, and the public `/verify/:token` page (planned for Phase 6) is delivered now so the receipt's QR code already works. It shows a masked name, status, service and Mission only. | BR-A8-01/02/05; open item 2. |
| D40 | 2026-12-17 | **Officers see passport numbers masked in lists (last 4 characters) and in full only on the review screen**; search by passport needs the full number. | BR-M1-03. |
| D41 | 2026-12-17 | **An objection response is a private working copy (version n+1) until resubmit.** Form edits and new uploads are saved as the applicant goes, but the officer keeps seeing the submitted version; on resubmit the copy becomes the current version and replaced documents are marked, not deleted, so the officer can still open the originals. | BR-A7-05/06; avoids officers reviewing half-finished corrections. |
| D42 | 2026-12-17 | **During a response, documents already sent can only be replaced, not removed**; a new upload can be undone, which restores the copy sent before. "Nothing changed" compares the form values and checks for new uploads. | BR-A7-04. |
| D28 | 2026-12-17 | **Captcha is an arithmetic sum** "a + b = ?", "a − b = ?", "a × b = ?" or "a ÷ b = ?" that the user answers with a number. Answers are whole numbers 0–99 (no negatives, division always exact). Drawn in Noto Sans Bold, dark key-blue on white, with light noise lines; the audio alternative speaks the sum in words ("What is 24 divided by 6?"). Answer stored hashed, single use, 5 minutes. | Client request. Easier for people than distorted letters, readable at high contrast. ⚠ A sum is easier for bots to solve than distorted text; with D18 and D19, review captcha strength before production. |
| D27 | 2026-12-17 | **All tables live in their own Postgres schema `eseva`** (`DB_SCHEMA` to change); migrations use `?schema=eseva`, the app passes the same schema to the pg adapter. | The new Neon database already had a `"User"` table in `public` (created by something other than eSeva), so the first migration failed there. A dedicated schema avoids clashes with Neon add-ons or other tools. |
| D26 | 2026-12-17 | **Activation codes**: 6 digits, hashed, 5 wrong tries per code, 24 h validity; a new code cancels the old one; the email also has a one-click activation link. | PRD §7.3, BR-A1-04/12. |

## Open items to confirm with MEA (PRD §15)

1. Official DBIM Blue key/main values (#162F6A / #214AAB are unverified).
2. Acknowledgement receipt sample format.
3. Fees per Mission/service and currency.
4. Final document checklists and mandatory flags; upload size limit (200 KB today vs 2 MB proposed).
5. Form fields for Duplicate Birth and Death registration.
6. Whether minors can register themselves.
7. Web Information Manager name and contact; policy page content.
8. Production email service (NIC SMTP) details.
