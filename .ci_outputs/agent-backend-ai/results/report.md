# agent-backend-ai — execution report

Local execution worked in this sandbox (Node 22, `npm ci` from the public registry),
so no GitHub Actions run was needed.

## Commands and results

| Command | Result |
|---|---|
| `npx vitest run` (with `NEXT_PUBLIC_CLINIC_TODAY=2026-12-15`) | **PASSED** — 9 files, 74 tests |
| `npx tsc --noEmit` | **PASSED** — no type errors |
| `npm run build` (Next 15.5.29, env: clinic date + placeholder Supabase URL/key) | **PASSED** — 9 API routes compiled as dynamic (ƒ) |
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

Not run: end-to-end chat against a live Supabase project + OpenRouter key
(no credentials in this sandbox, and the live DB currently blocks the app —
see below).

## BLOCKER for the main AI — live database privileges / RLS

Target project looks like **`archnemix's Project` (ref `mmcwjkqlvxcxrtzsichm`)**:
schema, seed (3 doctors, 3 appointments, 9 profiles) and the
`appointments_doctor_start_booked_uidx` partial unique index all match
`supabase/migrations/202612150001_init.sql`.

Two gaps stop every authenticated read/write in the app (not just my routes):

1. **Table privileges for `authenticated` are missing.** `pg_class.relacl` is
   `{postgres=arwdDxtm/postgres,anon=Dxtm/postgres,authenticated=Dxtm/postgres,service_role=Dxtm/postgres}`
   → `authenticated` has TRUNCATE/REFERENCES/TRIGGER/MAINTAIN but **no
   SELECT / INSERT / UPDATE / DELETE** on any `public` table. PostgREST
   therefore answers `42501 permission denied for table …` before RLS is even
   evaluated.
2. **`pending_actions` has no SELECT policy** (only `pending_insert` and
   `pending_update`). `/api/proposals/:id/confirm` must re-load the proposal to
   re-validate it, so it needs to read the caller's own pending rows.

Proposed migration (needs main-AI approval — `supabase/**` is out of my scope):

```sql
-- table privileges for the RLS-bound API role
grant select, insert, update on public.appointments   to authenticated;
grant select, insert         on public.change_logs    to authenticated;
grant select, insert         on public.chat_messages  to authenticated;
grant select                 on public.profiles       to authenticated;
grant select                 on public.doctors        to authenticated;
grant select, insert, update on public.pending_actions to authenticated;

-- proposals are read back by the confirm/cancel endpoints
drop policy if exists pending_select on public.pending_actions;
create policy "pending_select" on public.pending_actions
  for select to authenticated
  using (patient_id = (select auth.uid()));
```

With those two changes the write paths in my routes match the existing policies:
`appointments_insert/appointments_update` (patient = uid),
`change_logs_insert` (`by_user_id = auth.uid()` — my code always sets
`by_user_id` to the caller), `chat_insert`, `pending_insert`/`pending_update`.

## Second finding (informational)

The other project in the org, **`shifacare-clinic` (ref `hsjlhmlesyhnwxqcllui`)**,
still has the *legacy* schema (`profiles.full_name`, `doctors.open_minute/close_minute`,
`appointments.note`, `change_log`, `chats`, `pending_actions.type`) and the repo
migration has **not** been applied there. If that project is used, the migration
must be applied first; my code targets the migration's schema (`display_name`,
`start_time/end_time`, `reason`, `change_logs`, `chat_messages`,
`pending_actions.action`).
