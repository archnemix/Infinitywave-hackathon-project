-- ============================================================================
-- ShifaCare Family Clinic — initial schema, RLS and demo seed
-- Migration: 202612150001_init
--
-- Rules enforced HERE (database is the last line of defence):
--   * partial UNIQUE index: two patients can never hold the same
--     (doctor, start_at) BOOKED slot, even under concurrent confirms
--   * RLS on every exposed table (publishable key is RLS-bound)
--   * privileged writes happen only through API routes (secret key)
-- ============================================================================

-- ── profiles ────────────────────────────────────────────────────────────────
-- NOTE: in the live project this table pre-existed (legacy app) with a
-- `display_name` column and an old role check. Reconciled on 2026-12-15:
--   * column is `display_name` (wire type Profile.fullName maps to it)
--   * role check now ('patient','reception','doctor')
--   * legacy trigger users_create_profile on auth.users was dropped
--     (signup is disabled for this app)
create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  email        text not null unique,
  display_name text not null,
  role         text not null default 'patient'
               check (role in ('patient', 'reception', 'doctor')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ── doctors (fixed demo schedule) ───────────────────────────────────────────
create table if not exists public.doctors (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique,
  name          text not null,
  specialty     text not null,
  working_days  smallint[] not null,      -- ISO: 0=Sun … 6=Sat
  start_time    time not null,            -- clinic-local (Asia/Karachi)
  end_time      time not null,
  display_order int not null default 0
);

-- ── appointments ────────────────────────────────────────────────────────────
create table if not exists public.appointments (
  id         uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.profiles (id),
  doctor_id  uuid not null references public.doctors (id),
  start_at   timestamptz not null,
  status     text not null default 'BOOKED'
             check (status in ('BOOKED', 'CANCELLED')),
  reason     text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- DOUBLE-BOOKING GUARD: only one BOOKED row per doctor+slot.
create unique index if not exists appointments_doctor_start_booked_uidx
  on public.appointments (doctor_id, start_at)
  where status = 'BOOKED';

create index if not exists appointments_patient_idx
  on public.appointments (patient_id, start_at);
create index if not exists appointments_doctor_start_idx
  on public.appointments (doctor_id, start_at);

-- ── change_logs (bonus: reception history) ──────────────────────────────────
create table if not exists public.change_logs (
  id             uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments (id) on delete cascade,
  action         text not null check (action in ('CREATE', 'RESCHEDULE', 'CANCEL')),
  old_start      timestamptz,
  new_start      timestamptz,
  by_user_id     uuid references public.profiles (id),
  by_role        text not null default 'patient'
                 check (by_role in ('patient', 'reception', 'doctor')),
  note           text,
  created_at     timestamptz not null default now()
);
create index if not exists change_logs_appt_idx
  on public.change_logs (appointment_id, created_at);

-- ── chat_messages (conversation memory across refreshes) ────────────────────
create table if not exists public.chat_messages (
  id         uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.profiles (id) on delete cascade,
  role       text not null check (role in ('user', 'assistant')),
  content    text not null,
  created_at timestamptz not null default now()
);
create index if not exists chat_messages_patient_idx
  on public.chat_messages (patient_id, created_at);

-- ── pending_actions (the confirmation gate) ─────────────────────────────────
-- The AI may only PROPOSE. Nothing mutates appointments until the patient
-- presses Confirm and the API re-validates + executes this row.
create table if not exists public.pending_actions (
  id         uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.profiles (id) on delete cascade,
  action     text not null check (action in ('BOOK', 'RESCHEDULE', 'CANCEL')),
  payload    jsonb not null,
  status     text not null default 'PENDING'
             check (status in ('PENDING', 'CONFIRMED', 'CANCELLED', 'EXPIRED')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index if not exists pending_actions_patient_idx
  on public.pending_actions (patient_id, created_at);

-- ═══════════════════════════════════════════════════════════════════════════
-- ROW LEVEL SECURITY (publishable key can only reach these policies)
-- ═══════════════════════════════════════════════════════════════════════════
alter table public.profiles       enable row level security;
alter table public.doctors        enable row level security;
alter table public.appointments   enable row level security;
alter table public.change_logs    enable row level security;
alter table public.chat_messages  enable row level security;
alter table public.pending_actions enable row level security;

-- Helper: security definer avoids the classic "policy selects its own table"
-- recursion when checking the caller's role.
create or replace function public.is_reception()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'reception'
  );
$$;
revoke all on function public.is_reception() from public;
grant execute on function public.is_reception() to authenticated;

-- profiles: self-read, or any row readable by reception
drop policy if exists profiles_select on public.profiles;
create policy "profiles_select"
  on public.profiles for select
  to authenticated
  using (id = (select auth.uid()) or public.is_reception());

-- doctors: catalog is public to signed-in users
drop policy if exists doctors_select on public.doctors;
create policy "doctors_select"
  on public.doctors for select
  to authenticated
  using (true);

-- appointments: patients read their own; reception reads everything.
-- All writes go through API routes (secret key) — no client write policies.
drop policy if exists appointments_select on public.appointments;
create policy "appointments_select"
  on public.appointments for select
  to authenticated
  using (patient_id = (select auth.uid()) or public.is_reception());

-- chat: own rows only (chat is written by the API)
drop policy if exists chat_select on public.chat_messages;
create policy "chat_select"
  on public.chat_messages for select
  to authenticated
  using (patient_id = (select auth.uid()) or public.is_reception());

-- change_logs: readable by the appointment's patient and reception
drop policy if exists change_logs_select on public.change_logs;
create policy "change_logs_select"
  on public.change_logs for select
  to authenticated
  using (
    public.is_reception()
    or exists (
      select 1 from public.appointments a
      where a.id = appointment_id and a.patient_id = (select auth.uid())
    )
  );

-- pending_actions: API-mediated writes + the caller may read their OWN
-- pending proposals (confirm/cancel endpoints re-load them for re-validation).
drop policy if exists pending_select on public.pending_actions;
create policy "pending_select"
  on public.pending_actions for select
  to authenticated
  using (patient_id = (select auth.uid()));

-- ── Table privileges ────────────────────────────────────────────────────────
-- PostgREST checks role privileges BEFORE RLS. This project's default
-- privileges did not include DML for `authenticated`, so grant explicitly.
-- No DELETE: cancellation = status update; reset runs security-definer.
grant select, insert, update on public.appointments    to authenticated;
grant select, insert         on public.change_logs     to authenticated;
grant select, insert         on public.chat_messages   to authenticated;
grant select                 on public.profiles        to authenticated;
grant select                 on public.doctors        to authenticated;
grant select, insert, update on public.pending_actions to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- reset_demo_data(): wipes dynamic data, restores the exact seed from the
-- challenge pack. Called ONLY by POST /api/reception/reset (role-checked).
-- ═══════════════════════════════════════════════════════════════════════════
create or replace function public.reset_demo_data()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nadia  uuid;
  v_kashif uuid;
  v_amna   uuid;
  v_bilal  uuid;
  v_usama  uuid;
  v_rabia  uuid;
begin
  -- Only reception may CALL this as an authenticated user.
  -- (null auth.uid() = direct SQL contexts such as seeding.)
  if (select auth.uid()) is not null
     and not exists (
       select 1 from public.profiles
       where id = (select auth.uid()) and role = 'reception'
     ) then
    raise exception 'forbidden: reception only';
  end if;

  -- wipe everything dynamic
  -- (WHERE clauses required: PostgREST sessions run with pg_safeupdate.)
  delete from public.change_logs   where id is not null;
  delete from public.pending_actions where id is not null;
  delete from public.chat_messages where id is not null;
  delete from public.appointments where id is not null;

  -- resolve ids by natural keys
  select id into v_nadia  from public.doctors where slug = 'nadia';
  select id into v_kashif from public.doctors where slug = 'kashif';
  select id into v_amna   from public.doctors where slug = 'amna';
  select id into v_bilal  from public.profiles where email = 'bilal@shifacare.example';
  select id into v_usama  from public.profiles where email = 'usama@shifacare.example';
  select id into v_rabia  from public.profiles where email = 'rabia@shifacare.example';

  if v_nadia is null or v_kashif is null or v_amna is null
     or v_bilal is null or v_usama is null or v_rabia is null then
    raise exception 'Seed prerequisites missing (doctors or profiles not seeded)';
  end if;

  -- exact three seeded appointments (all BOOKED)
  insert into public.appointments (patient_id, doctor_id, start_at, status, reason)
  values
    (v_bilal,  v_nadia,  '2026-12-17 11:00:00+05', 'BOOKED', null),
    (v_usama,  v_kashif, '2026-12-16 16:00:00+05', 'BOOKED', null),
    (v_rabia,  v_amna,   '2026-12-17 11:00:00+05', 'BOOKED', 'Child check-up');
end;
$$;

-- Callable by authenticated users; the function body itself enforces
-- the reception role (there is no secret/service key in this app).
revoke all on function public.reset_demo_data() from public, anon, service_role;
grant execute on function public.reset_demo_data() to authenticated;

-- ── seed static catalog data (idempotent) ───────────────────────────────────
insert into public.doctors (slug, name, specialty, working_days, start_time, end_time, display_order)
values
  ('nadia',  'Dr. Nadia Rehman',  'General Physician',      '{1,2,3,4,5}', '10:00', '13:00', 1),
  ('kashif', 'Dr. Kashif Mir',    'Dentist',                '{1,3,5}',     '15:00', '18:00', 2),
  ('amna',   'Dr. Amna Farooq',   'Paediatrician',          '{2,4}',       '11:00', '14:00', 3)
on conflict (slug) do update set
  name = excluded.name,
  specialty = excluded.specialty,
  working_days = excluded.working_days,
  start_time = excluded.start_time,
  end_time = excluded.end_time,
  display_order = excluded.display_order;
