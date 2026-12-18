# eSeva MEA Portal

**eSeva (SEWA) – Indian Consular Services System**: a portal where applicants register, apply for a consular service at an Indian Mission abroad, upload documents, respond to objections and book an appointment, and where Mission officers review and decide applications.

> **Status:** Phase 7 of 8 – hardening (all phases built). See [PRD.md](PRD.md) for the full requirements and [DECISIONS.md](DECISIONS.md) for choices made along the way.
>
> This is an independent build. Demo deployments are not the official MEA portal.

## Stack

| Layer | Choice |
| --- | --- |
| Web | React 18 + TypeScript, Vite, React Router, TanStack Query, React Hook Form + Zod, CSS Modules with design tokens |
| API | NestJS + TypeScript, Prisma 7 + PostgreSQL |
| Shared | `packages/shared` – statuses, workflow transitions, validation schemas |
| Tests | Vitest, Supertest, Playwright + axe-core |
| Hosting | Vercel (static web + serverless API), Neon PostgreSQL, Vercel Blob |

```
apps/web         React app  (http://localhost:5173)
apps/api         NestJS API (http://localhost:3000/api/v1)
packages/shared  Shared types and rules
design/          Approved dashboard design, design spec, MEA logo
e2e/             Playwright end-to-end and accessibility tests
api/index.js     Vercel function entry for the API
```

## Run locally

Requires Node.js 22 or newer.

```bash
npm install
cp .env.example apps/api/.env      # then set DATABASE_URL
npm run dev                        # web on :5173, API on :3000
```

Database:

```bash
npm run db:local -w @eseva/api     # optional: local Postgres 16 on :5433, no Docker
npm run db:migrate -w @eseva/api   # create tables
npm run seed                       # masters, officers, slots, notices
SEED_DEMO=true npm run seed        # plus the demo applicant
```

Use `docker-compose up` if you want Postgres and Mailpit in Docker, or point `DATABASE_URL` at Neon. Without SMTP, emails (activation codes, reset links) appear at http://localhost:5173/dev/outbox.

## Tests

```bash
npm test             # unit + API tests
npm run test:e2e     # Playwright + axe (starts the web app)
```

### Test the production build locally

```
npm run build -w @eseva/web
node scripts/serve-dist.mjs        # http://localhost:4173 with Vercel's headers (CSP), API proxied to :3000
E2E_BASE_URL=http://localhost:4173 npx playwright test
```

## Build phases (PRD §14)

| Phase | Deliverable | Status |
| --- | --- | --- |
| 0 | Monorepo, data model, seed, tokens, shell components, `/styleguide` | ✅ |
| 1 | Landing page, register, activate, login, password reset, captcha, session timeout | ✅ |
| 2 | Complete profile, My Profile, applicant dashboard | ✅ |
| 3 | Apply wizard, documents, submit, auto-assignment, emails, My Applications | ✅ |
| 4 | Officer dashboard, queue, review screen, objection / approve / reject | ✅ |
| 5 | Objection loop: respond, versions, compare | ✅ |
| 6 | Appointment booking, receipts with QR, verification page | ✅ |
| 7 | Hardening: accessibility, security, responsive, full test suite | ✅ |
