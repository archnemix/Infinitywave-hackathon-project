# ShifaCare Family Clinic — AI Booking Assistant

A conversational AI booking assistant for **ShifaCare Family Clinic, Islamabad**.
Patients chat in English or Roman Urdu to book, reschedule, and cancel appointments;
the AI *understands and proposes* — the **backend and database decide** availability,
block double-bookings, and save every change with a full audit trail.

🌐 **Live demo:** https://shifacare-clinic-archnemix-1436s-projects.vercel.app
🎬 **Video:** _(≤3 min walkthrough — link added at submission)_

## Demo logins (no signup, no OTP, no captcha)

| Role | Email | Password |
|---|---|---|
| Reception | `reception@shifacare.example` | `Demo123!` |
| Patient | `bilal@shifacare.example` | `Demo123!` |
| Patient | `usama@shifacare.example` | `Demo123!` |
| Patient | `rabia@shifacare.example` | `Demo123!` |
| Patient | `hira@shifacare.example` | `Demo123!` |
| Doctor | `nadia@shifacare.example` (GP) | `Demo123!` |
| Doctor | `kashif@shifacare.example` (Dentist) | `Demo123!` |
| Doctor | `amna@shifacare.example` (Paediatrician) | `Demo123!` |

## What it does

- **Chat booking in English & Roman Urdu** — "kal doctor nadia se milna hai" works.
- **Reschedule with confirmation** — the AI proposes; *nothing changes until the
  patient taps Confirm*. Reception sees every change with before/after history.
- **Double-booking is impossible** — enforced by a partial `UNIQUE` index on
  `(doctor_id, start_at)` in Postgres plus a backend re-check; conflicts return
  **409 with alternatives**.
- **Edge cases** — closed days (Sat/Sun), doctor not working that day, emergencies
  → advised to call **1122**, privacy refusal when asked for others' data.
- **Loading/progress messages** in the chat while the assistant checks the DB.
- **Reception dashboard** — today's queue, full schedule, patient search,
  change history, and a one-click **Reset demo data** button.
- **Fixed demo date** — the clinic "today" is pinned to **Tue 15 Dec 2026**
  (`NEXT_PUBLIC_CLINIC_TODAY`), so every judge sees the same state.

## Architecture (AI understands — backend decides)

```
Browser (Next.js 16, React 19, Tailwind 4)
   │  chat: SSE streaming (progress → content → confirmation card)
   ▼
/api/chat  ──►  tool-calling loop  ──►  OpenRouter (primary/fallback models)
   │                │
   │                └─ tools: find_slots / book / reschedule / cancel …
   ▼
Role-scoped REST routes (JWT-verified)  ──►  Supabase Postgres (RLS)
                                                 │
                                                 ├─ partial UNIQUE index blocks double-booking
                                                 ├─ appointments + change_logs audit trail
                                                 └─ security-definer reset_demo_data()
```

Key rule: **the model never writes to the database.** Every mutation flows through
validated API routes that re-check availability and permissions; the AI only picks
tools and phrases the answer. Booking success/failure is decided by Postgres.

## Tech stack

- **Frontend:** Next.js 16 (App Router), React 19, Tailwind CSS 4, TypeScript
- **Backend:** Next.js route handlers, SSE streaming, tool-calling agent loop
- **AI:** OpenRouter (`meta-llama/llama-3.3-70b-instruct:free` primary, fallback configured)
- **Database/Auth:** Supabase (Postgres + GoTrue), RLS + role checks
- **Deploy:** Vercel · **CI:** GitHub Actions (17-check e2e suite)

## Testing

- `npx vitest run` — 74 unit tests (slot logic, DTOs, tools, prompt contract).
- Remote e2e (`.github/workflows/main-e2e.yml`) — logins, RBAC, seed data,
  privacy, availability, double-booking 409 + alternatives, confirm/cancel,
  reception reset, plus AI flows (reschedule-understand, emergency → 1122,
  closed-day explanation). Latest run: **17/17 passed**.

## Run locally

```bash
npm install
cp .env.example .env.local   # fill Supabase URL/key + clinic date
npm run dev                  # http://localhost:3000
```

No secrets are committed; `.env.example` lists every required variable by name.

## Repository layout

- `src/app/**` — pages (login, patient chat, reception dashboard) + API routes
- `src/lib/ai/**` — agent loop, tools, prompts (AI only *understands/decides*)
- `src/lib/booking/**` — slot math + `execute.ts` (the only path that writes)
- `supabase/migrations/**` — schema, RLS, partial unique index, seed/reset functions
- `tests/e2e.mjs` — end-to-end judge-journey suite (runs in GitHub Actions)
- `docs/ARCHITECTURE.md` — full contract between UI, API, AI, and DB
