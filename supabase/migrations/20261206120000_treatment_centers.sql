-- Treatment center partners: centers (with their logo and colors), programs, enrollment codes, staff,
-- enrolled members (with consent), and the small daily summaries the phone uploads for enrolled members.
--
-- Privacy design:
--  - A center sees only totals for groups of 11 or more (org_report). Never names, notes, letters, journals, the
--    Seven, Pass it on notes, location or anything a person wrote.
--  - Days are counted from discharge (d = days since discharge), not calendar dates.
--  - The summaries are worked out on the person's phone and uploaded only while they are enrolled.
--  - Leaving the program deletes everything that was shared, in one step.

create table public.orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  short_name text not null default '' check (char_length(short_name) <= 30),
  color_primary text not null default '#3438a8' check (color_primary ~ '^#[0-9a-fA-F]{6}$'),
  color_accent text not null default '#ff6a4d' check (color_accent ~ '^#[0-9a-fA-F]{6}$'),
  logo_path text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.org_programs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 60),
  created_at timestamptz not null default now()
);
create index org_programs_org_idx on public.org_programs (org_id);

create table public.org_codes (
  code text primary key check (code ~ '^[A-Z0-9]{6,12}$'),
  org_id uuid not null references public.orgs(id) on delete cascade,
  program_id uuid not null references public.org_programs(id) on delete cascade,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index org_codes_program_idx on public.org_codes (program_id);
create index org_codes_org_idx on public.org_codes (org_id);

create table public.org_staff (
  org_id uuid not null references public.orgs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'viewer' check (role in ('viewer', 'manager')),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index org_staff_user_idx on public.org_staff (user_id);

-- One row per enrollment. Its id is the anonymous member key the summaries are stored under.
create table public.org_members (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  program_id uuid not null references public.org_programs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  discharged_on date not null,
  consent_version int not null,
  consented_at timestamptz not null default now(),
  last_seen timestamptz,
  left_at timestamptz
);
create unique index org_members_one_active on public.org_members (user_id) where left_at is null;
create index org_members_org_idx on public.org_members (org_id, program_id) where left_at is null;

create table public.member_days (
  member_id uuid not null references public.org_members(id) on delete cascade,
  d int not null check (d between 0 and 730),
  checked_in boolean not null default false,
  lapse boolean not null default false,
  kept boolean not null default false,
  meetings smallint not null default 0,
  plan_due smallint not null default 0,
  plan_done smallint not null default 0,
  doses_due smallint not null default 0,
  doses_taken smallint not null default 0,
  rides smallint not null default 0,
  ride_before numeric(3,1),
  ride_after numeric(3,1),
  seven smallint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (member_id, d)
);

alter table public.orgs enable row level security;
alter table public.org_programs enable row level security;
alter table public.org_codes enable row level security;
alter table public.org_staff enable row level security;
alter table public.org_members enable row level security;
alter table public.member_days enable row level security;

-- Members read their own enrollment and their own summaries ("What your center sees"). Everything else goes
-- through the functions below or the admin function (service role).
create policy "org members: read own" on public.org_members for select to authenticated using (user_id = (select auth.uid()));
create policy "member days: read own" on public.member_days for select to authenticated
  using (member_id in (select id from public.org_members where user_id = (select auth.uid())));
revoke insert, update, delete on public.org_members, public.member_days from authenticated, anon;
revoke all on public.orgs, public.org_programs, public.org_codes, public.org_staff from authenticated, anon;

-- Logos are public brand images (PNG, JPEG or WebP; no SVG). Uploaded by the admin function only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('org-logos', 'org-logos', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------------------------------------------

create or replace function public.my_org() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'member_id', m.id, 'org_id', o.id, 'name', o.name, 'short_name', o.short_name, 'program', p.name,
    'color_primary', o.color_primary, 'color_accent', o.color_accent, 'logo_path', o.logo_path,
    'discharged_on', m.discharged_on, 'consented_at', m.consented_at)
  from public.org_members m
  join public.orgs o on o.id = m.org_id
  join public.org_programs p on p.id = m.program_id
  where m.user_id = (select auth.uid()) and m.left_at is null
  limit 1
$$;

-- Join a center's program with the code it gave you. Ends (and deletes the shared data of) any other enrollment.
create or replace function public.join_org(p_code text, p_discharged date, p_consent int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); c record;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_consent is null or p_consent < 1 then raise exception 'consent needed' using errcode = '22023'; end if;
  if p_discharged is null or p_discharged < current_date - 730 or p_discharged > current_date + 365 then
    raise exception 'discharge date out of range' using errcode = '22023';
  end if;
  select k.code, k.org_id, k.program_id into c
    from public.org_codes k join public.orgs o on o.id = k.org_id
   where k.code = upper(btrim(p_code)) and k.active and o.active;
  if c.code is null then raise exception 'code not found' using errcode = 'P0002'; end if;
  delete from public.member_days where member_id in (select id from public.org_members where user_id = uid and left_at is null);
  update public.org_members set left_at = now() where user_id = uid and left_at is null;
  insert into public.org_members (org_id, program_id, user_id, discharged_on, consent_version)
  values (c.org_id, c.program_id, uid, p_discharged, p_consent);
  return public.my_org();
end $$;

-- Leave the program: everything that was shared is deleted, and nothing more is sent.
create or replace function public.leave_org() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  delete from public.member_days where member_id in (select id from public.org_members where user_id = uid and left_at is null);
  update public.org_members set left_at = now() where user_id = uid and left_at is null;
end $$;

-- The phone's daily summaries for an enrolled member. Values are clamped; days outside 0–730 are ignored.
create or replace function public.save_member_days(p_rows jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); mid uuid; n int := 0; r jsonb;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select id into mid from public.org_members where user_id = uid and left_at is null;
  if mid is null then return 0; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 800 then raise exception 'bad rows' using errcode = '22023'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if (r->>'d') is null or (r->>'d')::int not between 0 and 730 then continue; end if;
    insert into public.member_days as t (member_id, d, checked_in, lapse, kept, meetings, plan_due, plan_done, doses_due, doses_taken, rides, ride_before, ride_after, seven, updated_at)
    values (
      mid, (r->>'d')::int,
      coalesce((r->>'checked_in')::boolean, false), coalesce((r->>'lapse')::boolean, false), coalesce((r->>'kept')::boolean, false),
      least(greatest(coalesce((r->>'meetings')::int, 0), 0), 20),
      least(greatest(coalesce((r->>'plan_due')::int, 0), 0), 50), least(greatest(coalesce((r->>'plan_done')::int, 0), 0), 50),
      least(greatest(coalesce((r->>'doses_due')::int, 0), 0), 50), least(greatest(coalesce((r->>'doses_taken')::int, 0), 0), 50),
      least(greatest(coalesce((r->>'rides')::int, 0), 0), 50),
      case when (r->>'ride_before') is null then null else least(greatest((r->>'ride_before')::numeric, 0), 10) end,
      case when (r->>'ride_after') is null then null else least(greatest((r->>'ride_after')::numeric, 0), 10) end,
      least(greatest(coalesce((r->>'seven')::int, 0), 0), 7),
      now())
    on conflict (member_id, d) do update set
      checked_in = excluded.checked_in, lapse = excluded.lapse, kept = excluded.kept, meetings = excluded.meetings,
      plan_due = excluded.plan_due, plan_done = excluded.plan_done, doses_due = excluded.doses_due, doses_taken = excluded.doses_taken,
      rides = excluded.rides, ride_before = excluded.ride_before, ride_after = excluded.ride_after, seven = excluded.seven, updated_at = now();
    n := n + 1;
  end loop;
  update public.org_members set last_seen = now() where id = mid;
  return n;
end $$;

create or replace function public.is_org_staff(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.org_staff where org_id = p_org and user_id = (select auth.uid()))
      or exists (select 1 from public.admins where user_id = (select auth.uid()))
$$;

-- Centers this staff member can see (admins see all), with programs and enrollment codes.
create or replace function public.my_staff_orgs() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', o.id, 'name', o.name, 'short_name', o.short_name, 'color_primary', o.color_primary, 'color_accent', o.color_accent,
    'logo_path', o.logo_path,
    'role', coalesce((select s.role from public.org_staff s where s.org_id = o.id and s.user_id = (select auth.uid())), 'admin'),
    'programs', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name,
        'codes', coalesce((select jsonb_agg(k.code order by k.created_at) from public.org_codes k where k.program_id = p.id and k.active), '[]'::jsonb))
        order by p.created_at) from public.org_programs p where p.org_id = o.id), '[]'::jsonb)
  ) order by o.name), '[]'::jsonb)
  from public.orgs o
  where o.active and public.is_org_staff(o.id)
$$;

-- A center's outcomes report. Everyone enrolled (and not left) whose discharge falls in the window is counted.
-- People who stop using the app count as lost to follow-up, never dropped. Any figure resting on fewer than 11
-- people is withheld (null, suppressed = true).
create or replace function public.org_report(p_org uuid, p_program uuid default null, p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  k constant int := 11;
  res jsonb;
begin
  if not public.is_org_staff(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  with cohort as (
    select m.id, (current_date - m.discharged_on) as elapsed
      from public.org_members m
     where m.org_id = p_org and m.left_at is null and m.discharged_on <= current_date
       and (p_program is null or m.program_id = p_program)
       and (p_from is null or m.discharged_on >= p_from)
       and (p_to is null or m.discharged_on <= p_to)
  ),
  ms as (select unnest(array[30, 60, 90, 180, 270, 365]) as m),
  per as (
    select ms.m, c.id,
      exists (select 1 from public.member_days x where x.member_id = c.id and x.d between ms.m - 6 and ms.m and x.checked_in) as active,
      exists (select 1 from public.member_days x where x.member_id = c.id and x.d between 0 and ms.m and x.lapse) as returned
    from ms join cohort c on c.elapsed >= ms.m
  ),
  milestones as (
    select ms.m,
      count(per.id) as eligible,
      count(*) filter (where per.active) as active,
      count(*) filter (where per.active and not per.returned) as sober,
      count(*) filter (where per.returned) as returned,
      count(*) filter (where per.id is not null and not per.active) as lost
    from ms left join per on per.m = ms.m
    group by ms.m
  ),
  firsts as (
    select c.id, min(x.d) as f from cohort c join public.member_days x on x.member_id = c.id and x.lapse and x.d <= 365 group by c.id
  ),
  comeback as (
    select count(*) as n,
      count(*) filter (where exists (select 1 from public.member_days y where y.member_id = f.id and y.d between f.f + 1 and f.f + 7 and y.checked_in and not y.lapse)) as back
    from firsts f
  ),
  days as (
    select x.* from public.member_days x join cohort c on c.id = x.member_id where x.d <= 365
  ),
  eng as (
    select
      count(distinct member_id) as members,
      count(*) as member_days,
      sum(case when checked_in then 1 else 0 end) as checkins,
      sum(case when kept then 1 else 0 end) as kept,
      sum(meetings) as meetings,
      sum(plan_due) as plan_due, sum(plan_done) as plan_done,
      sum(doses_due) as doses_due, sum(doses_taken) as doses_taken,
      count(distinct member_id) filter (where doses_due > 0) as med_members,
      sum(rides) as rides,
      sum(ride_before * rides) filter (where ride_before is not null and ride_after is not null) as rb,
      sum(ride_after * rides) filter (where ride_before is not null and ride_after is not null) as ra,
      sum(rides) filter (where ride_before is not null and ride_after is not null) as rated
    from days
  ),
  sev as (
    select count(*) as n, count(*) filter (where s >= 3) as three
    from (select distinct on (member_id) member_id, seven as s from days order by member_id, d desc) z
  ),
  months as (
    select to_char(date_trunc('month', m.discharged_on), 'YYYY-MM') as month, count(*) as n
      from public.org_members m join cohort c on c.id = m.id group by 1 order by 1
  )
  select jsonb_build_object(
    'min_group', k,
    'cohort', (select count(*) from cohort),
    'cohort_suppressed', (select count(*) from cohort) < k,
    'by_month', (select coalesce(jsonb_agg(jsonb_build_object('month', month, 'n', case when n >= k then n end, 'suppressed', n < k)), '[]'::jsonb) from months),
    'milestones', (select jsonb_agg(jsonb_build_object(
        'day', m, 'eligible', case when eligible >= k then eligible end, 'suppressed', eligible < k,
        'active', case when eligible >= k then round(100.0 * active / eligible) end,
        'sober', case when eligible >= k then round(100.0 * sober / eligible) end,
        'returned', case when eligible >= k then round(100.0 * returned / eligible) end,
        'lost', case when eligible >= k then round(100.0 * lost / eligible) end) order by m) from milestones),
    'comeback', (select jsonb_build_object('n', case when n >= k then n end, 'suppressed', n < k,
        'pct', case when n >= k then round(100.0 * back / n) end) from comeback),
    'engagement', (select jsonb_build_object(
        'members', case when members >= k then members end, 'suppressed', members < k,
        'checkins_per_week', case when members >= k and member_days > 0 then round(7.0 * checkins / member_days, 1) end,
        'kept_pct', case when members >= k and member_days > 0 then round(100.0 * kept / member_days) end,
        'meetings_per_week', case when members >= k and member_days > 0 then round(7.0 * meetings / member_days, 1) end,
        'plan_pct', case when members >= k and plan_due > 0 then round(100.0 * plan_done / plan_due) end,
        'med_pct', case when med_members >= k and doses_due > 0 then round(100.0 * doses_taken / doses_due) end,
        'med_suppressed', med_members < k,
        'rides_per_month', case when members >= k and member_days > 0 then round(30.0 * rides / member_days, 1) end,
        'ride_before', case when members >= k and rated > 0 then round(rb / rated, 1) end,
        'ride_after', case when members >= k and rated > 0 then round(ra / rated, 1) end) from eng),
    'seven3_pct', (select case when n >= k then round(100.0 * three / n) end from sev)
  ) into res;
  return res;
end $$;

revoke execute on function public.my_org(), public.join_org(text, date, int), public.leave_org(), public.save_member_days(jsonb),
  public.is_org_staff(uuid), public.my_staff_orgs(), public.org_report(uuid, uuid, date, date) from public, anon;
grant execute on function public.my_org(), public.join_org(text, date, int), public.leave_org(), public.save_member_days(jsonb),
  public.my_staff_orgs(), public.org_report(uuid, uuid, date, date) to authenticated;
