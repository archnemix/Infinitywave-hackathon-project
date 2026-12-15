-- ============================================================================
-- ShifaCare — demo seed (idempotent). Safe to run repeatedly.
-- Applied by the main AI via the Supabase connector (no secret keys in git).
--
-- Creates the EXACT demo accounts from the challenge pack §3:
--   password for all: Demo123!   (email confirmed, NO verification/OTP flow)
-- Then restores the exact three seeded appointments via reset_demo_data().
-- ============================================================================

-- 1) Auth users (email + password, confirmed) --------------------------------
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  confirmation_token, created_at, updated_at
)
select
  '00000000-0000-0000-0000-000000000000',
  gen_random_uuid(),
  'authenticated',
  'authenticated',
  v.email,
  extensions.crypt('Demo123!', extensions.gen_salt('bf')),
  now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object('full_name', v.full_name),
  '',
  now(),
  now()
from (values
  ('reception@shifacare.example', 'Reception Desk'),
  ('bilal@shifacare.example',     'Bilal Hassan'),
  ('usama@shifacare.example',     'Usama Tariq'),
  ('rabia@shifacare.example',     'Rabia Anwar'),
  ('hira@shifacare.example',      'Hira Siddiqui'),
  ('nadia@shifacare.example',     'Dr. Nadia Rehman'),
  ('kashif@shifacare.example',    'Dr. Kashif Mir'),
  ('amna@shifacare.example',      'Dr. Amna Farooq')
) as v(email, full_name)
where not exists (
  select 1 from auth.users u where u.email = v.email
);

-- 2) Identities (email provider) ---------------------------------------------
insert into auth.identities (
  id, user_id, provider, provider_id, identity_data,
  last_sign_in_at, created_at, updated_at
)
select
  gen_random_uuid(), u.id, 'email', u.id::text,
  jsonb_build_object(
    'sub', u.id::text, 'email', u.email,
    'email_verified', true, 'phone_verified', false
  ),
  now(), now(), now()
from auth.users u
where u.email like '%@shifacare.example'
  and not exists (
    select 1 from auth.identities i
    where i.provider = 'email' and i.provider_id = u.id::text
  );

-- 3) Profiles (roles) ---------------------------------------------------------
insert into public.profiles (id, email, display_name, role)
select
  u.id,
  u.email,
  v.full_name,
  v.role
from auth.users u
join (values
  ('reception@shifacare.example', 'Reception Desk',    'reception'),
  ('bilal@shifacare.example',     'Bilal Hassan',      'patient'),
  ('usama@shifacare.example',     'Usama Tariq',       'patient'),
  ('rabia@shifacare.example',     'Rabia Anwar',       'patient'),
  ('hira@shifacare.example',      'Hira Siddiqui',     'patient'),
  ('nadia@shifacare.example',     'Dr. Nadia Rehman',  'doctor'),
  ('kashif@shifacare.example',    'Dr. Kashif Mir',    'doctor'),
  ('amna@shifacare.example',      'Dr. Amna Farooq',   'doctor')
) as v(email, full_name, role) on v.email = u.email
on conflict (id) do update set
  display_name = excluded.display_name,
  role      = excluded.role;

-- 4) Exact three seeded appointments ------------------------------------------
select public.reset_demo_data();

-- Verification
select
  (select count(*) from auth.users where email like '%@shifacare.example') as auth_users,
  (select count(*) from public.profiles) as profiles,
  (select count(*) from public.doctors) as doctors,
  (select count(*) from public.appointments where status = 'BOOKED') as booked_appts;
