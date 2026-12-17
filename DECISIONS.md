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

## Open items to confirm with MEA (PRD §15)

1. Official DBIM Blue key/main values (#162F6A / #214AAB are unverified).
2. Acknowledgement receipt sample format.
3. Fees per Mission/service and currency.
4. Final document checklists and mandatory flags; upload size limit (200 KB today vs 2 MB proposed).
5. Form fields for Duplicate Birth and Death registration.
6. Whether minors can register themselves.
7. Web Information Manager name and contact; policy page content.
8. Production email service (NIC SMTP) details.
