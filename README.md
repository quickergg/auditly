# AUDITLY

PUP Lopez BSA Qualifying Exam Checker — Slice 1: Auth + Faculty Exam Flow.

## Stack
Next.js 14 App Router, TypeScript, Tailwind, Prisma + SQLite (dev), JWT + argon2 auth, vitest.

## Setup (Windows / PowerShell)

```powershell
npm install
copy .env.example .env       # then edit AUTH_SECRET to a 32+ char random string for prod
npx prisma migrate dev --name init
npm run db:seed
npm run dev
```

Open http://localhost:3000.

### Seeded accounts (all use password `password123`)
- `admin@auditly.local` (ADMIN — portal is a stub in slice 1)
- `faculty@auditly.local` (FACULTY — full flow)
- `juan@auditly.local`, `liza@auditly.local`, `andres@auditly.local` (STUDENT — portal is a stub)

## Faculty flow (slice 1)
1. Sign in as `faculty@auditly.local` / `password123`.
2. Open seeded class "BSA 4-A Qualifying Exam" or create a new one.
3. Add students if needed.
4. From the class detail page, click **New exam**.
5. On the exam page, click the **Questions editor** link. Fill 75 MCQ rows (use the **Fill blanks (dev)** button to populate placeholders fast).
6. Click **Save all questions**, then **Publish** the exam (button next to the DRAFT badge).
7. Open the **Roster & answers** tab → click **Enter answers** for each student, mark their bubbles, **Submit & score**.
8. Open **Results** to see ranked scores, pass rate, average.

## Scripts
- `npm run dev` — Next.js dev on :3000
- `npm run build && npm start` — production build
- `npm test` — vitest (13 tests: scoring + auth + golden-path)
- `npm run db:migrate` — Prisma dev migration
- `npm run db:seed` — re-seed
- `npm run db:reset` — wipe + remigrate + reseed
- `npm run db:studio` — Prisma Studio GUI

## Architecture notes
- Single Next.js app, both UI and API routes. No CORS.
- Auth: argon2 password hashing, JWT (HS256) in httpOnly `auditly_session` cookie. `src/middleware.ts` protects `/faculty/*`, `/student/*`, `/admin/*`, and `/api/{classes,exams,attempts,academic-years}/*`. `lib/rbac.ts` enforces role inside handlers.
- Scoring: pure function in `src/lib/scoring.ts` — no DB calls, fully unit-tested.
- Schema "enums" are modeled as `String` columns (`role`, `status`, `correctChoice`, `chosen`) because Prisma 5.x doesn't support SQLite enums. App-layer validation via Zod + TS string-union types keeps it safe. Postgres swap can later promote these to real enums without app-code changes.

## Switching to Postgres (later)
Change provider in `prisma/schema.prisma`:
```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}
```
Set `DATABASE_URL="postgresql://..."` in `.env`, then `npx prisma migrate dev --name init`. Optionally promote String "enum" columns to real Postgres enums in the same migration.

## Roadmap (later slices)
- Slice 2: student portal, admin academic-year and faculty management
- Slice 3: analytics dashboards (Recharts), CSV/PDF/Excel exports
- Slice 4: notifications writers + bell UI
- Slice 5: OCR/OMR scan-sheet upload (replaces manual answer entry)
- Slice 6: AI insights (optional)

## Design + plan
- Spec: `docs/superpowers/specs/2026-05-20-auditly-slice1-design.md`
- Plan: `docs/superpowers/plans/2026-05-20-auditly-slice1.md`
