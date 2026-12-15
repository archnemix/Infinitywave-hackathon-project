# agent-backend-ai — execution report

Local execution worked in this sandbox (Node 22, `npm ci` from the public registry),
so no GitHub Actions run was needed.

## Commands and results

| Command | Result |
|---|---|
| `npx vitest run` (with `NEXT_PUBLIC_CLINIC_TODAY=2026-12-15`) | **PASSED** — 9 files, 74 tests |
| `npx tsc --noEmit` | **PASSED** — no type errors |
| `npm run build` (Next 15.5.29, clinic date + placeholder Supabase URL/key) | **PASSED** — 9 API routes compiled as dynamic (ƒ) |
| `next start` + curl every route without a bearer token | **PASSED** — all return `401 {"error":{"code":"UNAUTHORIZED","message":"Please sign in to continue."}}` |

Raw vitest tail:

```
 ✓ src/lib/booking/execute.test.ts (11 tests)
 ✓ src/app/api/_lib/dto.test.ts (11 tests)
 ✓ src/lib/ai/tools.test.ts (10 tests)
 ✓ src/lib/booking/slots.test.ts (13 tests)   <- shared scaffold suite, still green
 ✓ src/lib/ai/cards.test.ts (3 tests)
 ✓ src/lib/ai/client.test.ts (6 tests)
 ✓ src/app/api/_lib/sse.test.ts (6 tests)
 ✓ src/lib/ai/progress.test.ts (6 tests)
 ✓ src/lib/ai/prompt.test.ts (8 tests)
 Test Files  9 passed (9)
      Tests  74 passed (74)
```

Not run: a real end-to-end chat turn (needs a live `OPENROUTER_API_KEY` and a
signed-in patient session — neither is available in this sandbox).

## Target project

`archnemix's Project` (**ref `mmcwjkqlvxcxrtzsichm`**) matches
`supabase/migrations/202612150001_init.sql`: `profiles.display_name`,
`doctors.slug/start_time/end_time/display_order`, `appointments.reason`,
`change_logs.by_user_id/by_role`, `chat_messages`, `pending_actions.action`,
plus `appointments_doctor_start_booked_uidx` and seeded data
(3 doctors, 3 appointments, 9 profiles).

## DB fix applied (approved: grants only)

`authenticated` had only `TRUNCATE, REFERENCES, TRIGGER, MAINTAIN` on every
`public` table (no SELECT/INSERT/UPDATE/DELETE), so PostgREST failed with
`42501 permission denied` before RLS was evaluated. Applied:

```sql
grant select, insert, update on public.appointments    to authenticated;
grant select, insert         on public.change_logs     to authenticated;
grant select, insert         on public.chat_messages   to authenticated;
grant select                 on public.profiles        to authenticated;
grant select                 on public.doctors         to authenticated;
grant select, insert, update on public.pending_actions to authenticated;
```

Verified afterwards (transaction as `authenticated`, claims = Bilal, rolled back):
`appointments` 1 row, `doctors` 3 rows, `profiles` 1 row, `chat_messages`/
`change_logs`/`pending_actions` 0 rows — no permission errors any more.

## STILL BLOCKING — `pending_actions` needs a SELECT policy (one line)

Measured in the same way, as `authenticated` (Bilal), inside a rolled-back tx:

| Probe | Result |
|---|---|
| `insert into pending_actions …` (no RETURNING) | **succeeds** |
| `insert … returning id` | **fails** `42501: new row violates row-level security policy for table "pending_actions"` |
| `select … from pending_actions` | 0 rows (silently filtered) |

Postgres checks SELECT policies against `RETURNING` rows, so with no SELECT
policy the API cannot read back a proposal id, and `/api/proposals/:id/confirm`
cannot re-load the proposal it must re-validate. Consequence until fixed:
`propose_booking` / `propose_reschedule` / `propose_cancel` return a friendly
error and never show a confirmation card, and confirm/cancel return 404.

Fix (main AI owns `supabase/**`):

```sql
drop policy if exists pending_select on public.pending_actions;
create policy "pending_select" on public.pending_actions
  for select to authenticated
  using (patient_id = (select auth.uid()));
```

Existing policies already match the write paths in the routes:
`appointments_insert`/`appointments_update` (patient = uid),
`change_logs_insert` (`by_user_id = auth.uid()` — the executor always sets it),
`chat_insert`, `pending_insert`/`pending_update`.

## Informational: the other project is still legacy

`shifacare-clinic` (ref `hsjlhmlesyhnwxqcllui`) still has the pre-migration
schema (`profiles.full_name`, `doctors.open_minute/close_minute`,
`appointments.note`, `change_log`, `chats`, `pending_actions.type`). Do not
point the app at it unless the migration is applied there first.
