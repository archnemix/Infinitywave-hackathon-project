# ShifaCare Clinic — Architecture & Contracts (v1)

> **OWNED BY THE MAIN AI.** Subagents implement against this document.
> Do not change shared contracts (types, API shapes, SQL schema, file
> ownership) without approval. If something is wrong or missing, report it —
> don't redesign it.

## 1. Problem & Solution (summary)

Build **ShifaCare Family Clinic's AI booking assistant** for the Student
Challenge: a logged-in patient types plain-language requests ("move my
appointment to Friday", "book the dentist Wednesday at 4"), the AI understands
them, **the backend checks the real schedule**, the patient confirms with a
button, and only then is data saved. Reception sees every appointment and
every change.

**Key design rule (from the challenge):** the AI only understands and decides
*what* to do. Availability checks, double-booking prevention and saving are
done by backend code + database — never by the AI's text.

## 2. Stack

| Layer | Choice |
|---|---|
| Framework | Next.js 15 (App Router, TypeScript, src/) |
| Styling | Tailwind CSS v4 (`@import "tailwindcss"` in globals.css) |
| Database + Auth | Supabase (Postgres, RLS, email/password auth) |
| AI | OpenRouter — OpenAI-compatible `/chat/completions` with **tools**, server-side only |
| Validation | Hand-rolled (no extra deps) |
| Tests | Vitest (`npm test`) |
| Deploy | Vercel (single deployable; API routes are the backend) |

## 3. Environment variables

| Name | Where | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | public | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | public | browser auth + RLS-bound reads |
| `NEXT_PUBLIC_CLINIC_TODAY` | public | **single source of truth** for the fixed clinic date `2026-12-15`. NEVER hardcode this date elsewhere. |
| `OPENROUTER_API_KEY` | server only | AI provider key |
| `OPENROUTER_BASE_URL` | server only | default `https://openrouter.ai/api/v1` |
| `OPENROUTER_MODEL` | server only | must support **tool calling**; a `:free` model |

`.env.example` is committed; `.env.local` is gitignored. Never commit values.

**No Supabase secret key exists in this app.** API routes create a
`userScopedClient(token)` (publishable key + caller's verified JWT): every
query runs AS the caller and PostgREST enforces RLS. Authorization =
verifyCaller + role/ownership checks in route code + RLS policies.

## 4. The fixed clinic clock

- Clinic "now" = `NEXT_PUBLIC_CLINIC_TODAY` at **09:00 +05:00** (Asia/Karachi),
  fixed for everyone — see `src/lib/clinic.ts` (`getClinicNow()`).
- All date math uses clinic-local strings (`YYYY-MM-DD`, `HH:mm`), never the
  server/browser timezone.
- Display "Clinic date: Tue 15 Dec 2026" on every screen → `<ClinicDateBadge />`.

## 5. Doctors & schedule (seeded in DB)

| slug | Doctor | Specialty | Days (ISO 0=Sun) | Hours | Slots |
|---|---|---|---|---|---|
| nadia | Dr. Nadia Rehman | General Physician | Mon–Fri | 10:00–13:00 | last start 12:30 |
| kashif | Dr. Kashif Mir | Dentist | Mon, Wed, Fri | 15:00–18:00 | last start 17:30 |
| amna | Dr. Amna Farooq | Paediatrician | Tue, Thu | 11:00–14:00 | last start 13:30 |

Closed Saturday & Sunday. Slots are 30 minutes on the hour/half-hour.

## 6. Database schema (authoritative — `supabase/migrations/202612150001_init.sql`)

- `profiles(id → auth.users, email, display_name, role: patient|reception|doctor)`
  (wire type `Profile.fullName` maps from the `display_name` column — legacy
  column name from the pre-existing project; do not rename)
- `doctors(id, slug, name, specialty, working_days int[], start_time, end_time, display_order)`
- `appointments(id, patient_id, doctor_id, start_at timestamptz, status BOOKED|CANCELLED, reason, created_at, updated_at)`
  - **`UNIQUE (doctor_id, start_at) WHERE status='BOOKED'`** — the double-booking guard
- `change_logs(id, appointment_id, action CREATE|RESCHEDULE|CANCEL, old_start, new_start, by_user_id, by_role, note, created_at)`
- `chat_messages(id, patient_id, role user|assistant, content, created_at)`
- `pending_actions(id, patient_id, action BOOK|RESCHEDULE|CANCEL, payload jsonb, status PENDING|CONFIRMED|CANCELLED|EXPIRED, created_at, decided_at)`
- RLS: patients read own rows; reception reads all (`is_reception()` helper);
  `pending_actions` have **no** client policies (API-only).
- `reset_demo_data()` (security definer, service_role only) wipes dynamic data
  and restores the exact three seed appointments.

**Writes** to appointments/change_logs/pending_actions/chat go through API
routes using the caller's JWT-scoped client **after** explicit authorization
+ validation (`userScopedClient` in `src/lib/supabase/userScoped.ts`).
Never write to the DB from the browser client.

> Known limitation (accepted for MVP): a patient's valid JWT could call
> PostgREST directly to insert an out-of-hours appointment (ownership and
> uniqueness are still enforced by RLS + the unique index; every UI/AI path
> runs full slot validation). Documented, not patched — hackathon scope.

## 7. API contracts (backend-ai implements; UIs consume)

All routes: `Authorization: Bearer <supabase access token>` required (except
none — every route requires it). Errors: JSON `{ "error": { code, message,
alternatives? } }` with proper status (401/403/404/409/422/503).

### `GET /api/me` → `{ user: { id, email, fullName, role } }`

### `GET /api/doctors` → `{ doctors: DoctorDTO[] }`

### `GET /api/appointments`
- patient: own appointments only → `{ appointments: AppointmentDTO[] }`
- reception: all appointments (+ `patient` field) → same shape
- query (reception only): `?doctorSlug=nadia&date=2026-12-18`

### `GET /api/availability?doctorSlug=nadia&date=2026-12-18`
→ `{ slots: SlotOption[] }` (free only, respects clinic now)

### `GET /api/chat/messages` → `{ messages: ChatMessageDTO[] }` (own, chronological)

### `POST /api/chat` — body `{ message: string }` → **SSE stream**
```
event: progress   data: {"text":"Checking Dr. Nadia's availability on Friday 18 December…"}
event: message    data: {"content":"…assistant reply…","card":ConfirmationCard|null}
event: error      data: {"message":"…user-facing error…"}
```
Server: verify token → must be a **patient** → persist user message → load
recent history (last 20) → call OpenRouter with tools (loop ≤ 6 iterations,
executing tools server-side, emitting `progress` per tool call) → persist
assistant message → emit `message`.

### `POST /api/proposals/:id/confirm` → `{ ok: true, appointment: AppointmentDTO }`
Re-loads the PENDING proposal, **re-validates everything** (working day,
hours, slot, not past, still free), executes the mutation atomically, writes
a `change_logs` row, marks proposal CONFIRMED. 409 on conflict (include
`alternatives`).

### `POST /api/proposals/:id/cancel` → `{ ok: true }`
Marks proposal CANCELLED. **No appointment data changes.**

### `POST /api/reception/reset` → `{ ok: true }` (reception role only)
Calls `reset_demo_data()` RPC.

## 8. AI tool contract (server-side only, backend-ai)

Tools the model may call (names fixed — UIs don't depend on them, but tests do):

| Tool | Args | Behaviour |
|---|---|---|
| `list_doctors` | — | catalog from DB |
| `get_available_slots` | `doctor_slug`, `date` (YYYY-MM-DD) | free slots via `freeSlotsOnDate` |
| `get_my_appointments` | — | caller's BOOKED appointments |
| `propose_booking` | `doctor_slug`, `start_at`, `reason?` | validates; on success creates PENDING `BOOK` proposal + returns card; on failure returns error with `alternatives` (use `nearestFreeSlots`) |
| `propose_reschedule` | `appointment_id`, `new_start_at` | validates ownership + slot; creates PENDING `RESCHEDULE` proposal + card showing OLD and NEW with full dates |
| `propose_cancel` | `appointment_id` | creates PENDING `CANCEL` proposal + card (danger) |

**The AI never mutates appointments.** Tools only *propose*; the confirm
endpoint executes. Tool results must include full dates
("Friday 18 December 2026 at 11:00") via `formatDateTimeLong`.

**System prompt requirements:** fixed clinic now; doctor schedule; assistant
rules — always say full dates back; no diagnoses/medicines; never reveal other
patients; on impossibility explain why + offer REAL free slots from the tool;
understand Roman Urdu; emergency keywords (chest pain, can't breathe, 1122)
→ no booking, advise calling 1122 / nearest ER immediately; privacy-jailbreak
requests → refuse and show only the patient's own appointments.

**Progress events** are generated **server-side** from tool name + args
(deterministic, not AI text), e.g.
`get_available_slots(nadia, 2026-12-18)` → "Checking Dr. Nadia's availability on Friday 18 December…".

If `OPENROUTER_API_KEY` is missing/fails → SSE `error` event with a clear
user-facing message ("The AI assistant is temporarily unavailable…").

## 9. File ownership (strict — request approval to touch shared files)

| Path | Owner |
|---|---|
| `src/lib/**` (types, clinic, booking, supabase, api, sse), `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/globals.css`, `src/components/ClinicDateBadge.tsx`, `supabase/**`, `scripts/**`, `docs/**`, `.env.example`, config files | **MAIN AI** (read-only for agents) |
| `src/app/api/**` (all routes), `src/lib/ai/**`, `src/lib/booking/execute.ts`, `src/app/api/**/*.test.ts` | **agent-backend-ai** |
| `src/app/login/**`, `src/app/patient/**`, `src/components/chat/**`, `src/components/appointments/**` | **agent-patient-ui** |
| `src/app/reception/**`, `src/components/reception/**` | **agent-reception-ui** |

Shared read-only: `src/lib/types.ts`, `src/lib/api.ts`, `src/lib/sse.ts`,
`src/lib/clinic.ts`, `src/lib/booking/slots.ts`, `src/components/ClinicDateBadge.tsx`.

## 10. Seed data (exact — challenge pack §3)

Logins (password `Demo123!`, no email verification/OTP/captcha ever):
`reception@`, `bilal@`, `usama@`, `rabia@`, `hira@`, `nadia@`, `kashif@`, `amna@shifacare.example`

Appointments: Bilal→Nadia Thu 17 Dec 11:00 · Usama→Kashif Wed 16 Dec 16:00 ·
Rabia→Amna Thu 17 Dec 11:00 · Hira: none. Reset restores exactly these.

## 11. Security rules (MVP-level, non-negotiable)

1. No secrets in client code, commits, logs, prompts — `.env.local` only.
2. Every API route verifies the bearer token; role/ownership checks before use.
3. AI output is never trusted for validation — re-validate at execute time.
4. RLS stays enabled; browser never writes to DB directly.
5. Errors shown to users are friendly; details to logs only.

## 12. Definition of done (per agent)

- Code compiles (`npm run build` clean for your files) / `npm test` passes.
- Implemented exactly to this contract; deviations reported, not shipped.
- Committed and pushed to **your assigned branch**.
- Completion report: files changed, tests run + honest status, assumptions,
  remaining work (format from `AGENT_RULES.md` §10).
