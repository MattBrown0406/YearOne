-- Year One Plus, error reports, sponsor and coach sharing, monthly center reports, life outcomes and event check-in.

-- ============================================================================================ Year One Plus
-- Who has Plus: an active App Store subscription (verified on our server from Apple's signed transaction), a
-- treatment program seat (enrolled in a center), or a hardship grant (offered only once Year One has 1,000 users).
-- Losing Plus never removes anything: the app keeps showing everything a person made or earned.
create table if not exists public.entitlements (
  source text not null check (source in ('apple', 'grant')),
  ref text not null check (char_length(ref) between 1 and 100),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id text not null default '' check (char_length(product_id) <= 100),
  expires_at timestamptz,
  revoked boolean not null default false,
  environment text not null default '' check (char_length(environment) <= 20),
  updated_at timestamptz not null default now(),
  primary key (source, ref)
);
create index if not exists entitlements_user_idx on public.entitlements (user_id);
alter table public.entitlements enable row level security;
revoke all on public.entitlements from authenticated, anon;

create or replace function public.plus_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); e record; prog boolean; users int;
begin
  if uid is null then return jsonb_build_object('plus', false); end if;
  select source, product_id, expires_at into e from public.entitlements
   where user_id = uid and not revoked and expires_at > now() order by (source = 'apple') desc, expires_at desc limit 1;
  prog := exists (select 1 from public.org_members m join public.orgs o on o.id = m.org_id where m.user_id = uid and m.left_at is null and o.active);
  select count(*) into users from auth.users;
  return jsonb_build_object(
    'plus', e.source is not null or prog,
    'source', case when e.source = 'apple' then 'apple' when prog then 'program' when e.source = 'grant' then 'grant' end,
    'expires_at', e.expires_at, 'product_id', e.product_id,
    'hardship_open', users >= 1000,
    'hardship_until', (select max(expires_at) from public.entitlements where user_id = uid and source = 'grant'));
end $$;

-- "I can't afford it right now": three months, renewable, no questions. Closed until Year One has 1,000 users.
create or replace function public.plus_hardship() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); cur timestamptz;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if (select count(*) from auth.users) < 1000 then raise exception 'not open yet' using errcode = 'P0001'; end if;
  select expires_at into cur from public.entitlements where source = 'grant' and ref = uid::text;
  if cur is not null and cur > now() + interval '14 days' then return public.plus_status(); end if;
  insert into public.entitlements (source, ref, user_id, product_id, expires_at)
  values ('grant', uid::text, uid, 'hardship', now() + interval '90 days')
  on conflict (source, ref) do update set expires_at = now() + interval '90 days', revoked = false, updated_at = now();
  return public.plus_status();
end $$;

-- ============================================================================================ error reports
-- Anonymous app errors: no account, no user id, no message text beyond a scrubbed error line, grouped by a
-- fingerprint. For fixing bugs only. Kept 90 days.
create table if not exists public.crash_groups (
  fingerprint text primary key check (fingerprint ~ '^[0-9a-f]{16,64}$'),
  kind text not null check (kind in ('js', 'promise', 'render')),
  message text not null check (char_length(message) <= 300),
  stack text not null default '' check (char_length(stack) <= 4000),
  screen text not null default '' check (char_length(screen) <= 100),
  platform text not null default '' check (char_length(platform) <= 20),
  app_version text not null default '' check (char_length(app_version) <= 40),
  count int not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now()
);
alter table public.crash_groups enable row level security;
revoke all on public.crash_groups from authenticated, anon;

create or replace function public.report_crash(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare fp text := lower(coalesce(p->>'fingerprint', ''));
begin
  if fp !~ '^[0-9a-f]{16,64}$' then return; end if;
  -- A flood guard: at most 200 new kinds of error an hour across everyone.
  if not exists (select 1 from public.crash_groups where fingerprint = fp)
     and (select count(*) from public.crash_groups where first_at > now() - interval '1 hour') >= 200 then return; end if;
  insert into public.crash_groups (fingerprint, kind, message, stack, screen, platform, app_version)
  values (fp, case when p->>'kind' in ('js', 'promise', 'render') then p->>'kind' else 'js' end,
          left(coalesce(p->>'message', ''), 300), left(coalesce(p->>'stack', ''), 4000), left(coalesce(p->>'screen', ''), 100),
          left(coalesce(p->>'platform', ''), 20), left(coalesce(p->>'app_version', ''), 40))
  on conflict (fingerprint) do update set count = public.crash_groups.count + 1, last_at = now(),
    app_version = excluded.app_version, screen = excluded.screen;
  delete from public.crash_groups where last_at < now() - interval '90 days';
end $$;

create or replace function public.admin_crashes() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.admins where user_id = (select auth.uid())) then raise exception 'not allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(g) order by g.last_at desc) from (select * from public.crash_groups order by last_at desc limit 200) g), '[]'::jsonb);
end $$;

-- ============================================================================================ sponsor and coach
-- A person can invite a sponsor or coach, who then sees only the fields the person chose, day by day, for the last
-- 30 days. It's a Contract term: sharing more takes effect now; sharing less, or ending it, waits 72 hours.
create table if not exists public.coach_links (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  coach_id uuid references auth.users(id) on delete cascade,
  invite_hash text unique,
  label text not null check (char_length(btrim(label)) between 1 and 60),
  fields text[] not null default '{}',
  pending_fields text[],
  pending_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  constraint coach_fields_ok check (fields <@ array['days', 'checkins', 'kept', 'meetings', 'plan', 'meds', 'appts', 'people', 'signs', 'returns']::text[]),
  constraint coach_pending_ok check (pending_fields is null or pending_fields <@ array['days', 'checkins', 'kept', 'meetings', 'plan', 'meds', 'appts', 'people', 'signs', 'returns']::text[])
);
create index if not exists coach_links_owner_idx on public.coach_links (owner_id);
create index if not exists coach_links_coach_idx on public.coach_links (coach_id);
alter table public.coach_links enable row level security;
revoke all on public.coach_links from authenticated, anon;

create table if not exists public.share_days (
  owner_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  row jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (owner_id, day)
);
alter table public.share_days enable row level security;
revoke all on public.share_days from authenticated, anon;

-- A link's fields right now (a reduction waiting out its 72 hours still shows the old fields), and whether it's live.
create or replace function public.coach_effective(l public.coach_links) returns text[]
language sql stable set search_path = '' as $$
  select case when l.pending_at is not null and l.pending_at <= now() then l.pending_fields else l.fields end
$$;
revoke execute on function public.coach_effective(public.coach_links) from public, anon, authenticated;

create or replace function public.coach_invite(p_label text, p_fields text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); tok text := encode(extensions.gen_random_bytes(18), 'hex'); lid uuid;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if (select count(*) from public.coach_links where owner_id = uid and (ends_at is null or ends_at > now())) >= 5 then raise exception 'at most 5' using errcode = 'P0001'; end if;
  insert into public.coach_links (owner_id, invite_hash, label, fields)
  values (uid, encode(extensions.digest(tok, 'sha256'), 'hex'), btrim(p_label), coalesce(p_fields, '{}')) returning id into lid;
  return jsonb_build_object('id', lid, 'token', tok);
end $$;

create or replace function public.my_coaches() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'label', l.label, 'accepted', l.coach_id is not null,
      'fields', public.coach_effective(l), 'pending_fields', case when l.pending_at > now() then l.pending_fields end,
      'pending_at', case when l.pending_at > now() then l.pending_at end, 'ends_at', l.ends_at, 'created_at', l.created_at) order by l.created_at), '[]'::jsonb)
  from public.coach_links l where l.owner_id = (select auth.uid()) and (l.ends_at is null or l.ends_at > now())
$$;

-- Change what a coach sees: more is immediate; anything less waits 72 hours (additions in the same change apply now).
create or replace function public.coach_set_fields(p_id uuid, p_fields text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.coach_links; cur text[]; nxt text[] := coalesce(p_fields, '{}');
begin
  select * into l from public.coach_links where id = p_id and owner_id = (select auth.uid()) and (ends_at is null or ends_at > now());
  if l.id is null then raise exception 'not found' using errcode = 'P0002'; end if;
  cur := public.coach_effective(l);
  if cur <@ nxt then
    update public.coach_links set fields = nxt, pending_fields = null, pending_at = null where id = p_id;
  else
    update public.coach_links set fields = array(select distinct unnest(cur || nxt)), pending_fields = nxt, pending_at = now() + interval '72 hours' where id = p_id;
  end if;
  return public.my_coaches();
end $$;

-- End sharing with a coach: waits 72 hours if they had accepted; an unused invite is simply withdrawn.
create or replace function public.coach_end(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.coach_links where id = p_id and owner_id = (select auth.uid()) and coach_id is null;
  update public.coach_links set ends_at = now() + interval '72 hours' where id = p_id and owner_id = (select auth.uid()) and ends_at is null;
  return public.my_coaches();
end $$;

-- Keep it as it was: cancel a waiting reduction or ending.
create or replace function public.coach_cancel(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  update public.coach_links set pending_fields = null, pending_at = null, ends_at = null
   where id = p_id and owner_id = (select auth.uid()) and (pending_at > now() or ends_at > now());
  return public.my_coaches();
end $$;

-- The person's phone keeps the last 30 days of shareable numbers here while anyone is connected.
create or replace function public.save_share_days(p_rows jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); n int := 0; r jsonb;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if not exists (select 1 from public.coach_links where owner_id = uid and coach_id is not null and (ends_at is null or ends_at > now())) then
    delete from public.share_days where owner_id = uid; return 0;
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 40 then raise exception 'bad rows' using errcode = '22023'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if (r->>'day') is null or (r->>'day')::date < current_date - 40 or (r->>'day')::date > current_date + 1 then continue; end if;
    insert into public.share_days (owner_id, day, row) values (uid, (r->>'day')::date, r - 'day')
    on conflict (owner_id, day) do update set row = excluded.row, updated_at = now();
    n := n + 1;
  end loop;
  delete from public.share_days where owner_id = uid and day < current_date - 40;
  return n;
end $$;

-- The coach's side.
create or replace function public.coach_accept(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); l public.coach_links;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select * into l from public.coach_links where invite_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
  if l.id is null then raise exception 'invite not found' using errcode = 'P0002'; end if;
  if l.owner_id = uid then raise exception 'that is your own invite' using errcode = '22023'; end if;
  update public.coach_links set coach_id = uid, invite_hash = null, accepted_at = now() where id = l.id;
  return jsonb_build_object('id', l.id, 'name', coalesce((select nullif(btrim(first_name), '') from public.profiles where id = l.owner_id), 'Someone'));
end $$;

create or replace function public.coach_people() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', coalesce(nullif(btrim(p.first_name), ''), 'Someone'),
      'fields', public.coach_effective(l), 'ends_at', l.ends_at, 'since', l.accepted_at) order by p.first_name), '[]'::jsonb)
  from public.coach_links l left join public.profiles p on p.id = l.owner_id
  where l.coach_id = (select auth.uid()) and (l.ends_at is null or l.ends_at > now())
$$;

create or replace function public.coach_view(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare l public.coach_links; f text[];
begin
  select * into l from public.coach_links where id = p_id and coach_id = (select auth.uid()) and (ends_at is null or ends_at > now());
  if l.id is null then raise exception 'not found' using errcode = 'P0002'; end if;
  f := public.coach_effective(l);
  return jsonb_build_object('fields', f, 'ends_at', l.ends_at,
    'name', coalesce((select nullif(btrim(first_name), '') from public.profiles where id = l.owner_id), 'Someone'),
    'days', coalesce((select jsonb_agg(jsonb_build_object('day', s.day) || (select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from jsonb_each(s.row) e(k, v) where k = any(f))
        order by s.day desc) from public.share_days s where s.owner_id = l.owner_id and s.day >= current_date - 30), '[]'::jsonb));
end $$;

-- ============================================================================================ monthly reports
create table if not exists public.org_report_recipients (
  org_id uuid not null references public.orgs(id) on delete cascade,
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 200),
  created_at timestamptz not null default now(),
  primary key (org_id, email)
);
alter table public.org_report_recipients enable row level security;
revoke all on public.org_report_recipients from authenticated, anon;

create table if not exists public.org_report_archive (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  month date not null,
  html text not null,
  sent_to int not null default 0,
  created_at timestamptz not null default now(),
  unique (org_id, month)
);
alter table public.org_report_archive enable row level security;
revoke all on public.org_report_archive from authenticated, anon;

create or replace function public.org_recipients(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_org_staff(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(email order by email) from public.org_report_recipients where org_id = p_org), '[]'::jsonb);
end $$;

create or replace function public.org_recipient_set(p_org uuid, p_email text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e text := lower(btrim(coalesce(p_email, '')));
begin
  if not public.is_org_manager(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_on then
    if (select count(*) from public.org_report_recipients where org_id = p_org) >= 20 then raise exception 'at most 20' using errcode = 'P0001'; end if;
    insert into public.org_report_recipients (org_id, email) values (p_org, e) on conflict do nothing;
  else
    delete from public.org_report_recipients where org_id = p_org and email = e;
  end if;
  return public.org_recipients(p_org);
end $$;

create or replace function public.org_archive(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_org_staff(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'month', to_char(month, 'YYYY-MM'), 'sent_to', sent_to, 'created_at', created_at) order by month desc)
    from public.org_report_archive where org_id = p_org), '[]'::jsonb);
end $$;

create or replace function public.org_archive_get(p_org uuid, p_id uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_org_staff(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  return (select html from public.org_report_archive where org_id = p_org and id = p_id);
end $$;

-- ============================================================================================ life outcomes
-- Once a month, for members on consent version 3: housing, work or school, ER or hospital, legal trouble, treatment
-- stays (each "in the last 30 days" where it applies). '' means "Prefer not to say". Only in group totals: never shown
-- by name, even for members who share their name.
create table if not exists public.member_life (
  member_id uuid not null references public.org_members(id) on delete cascade,
  d int not null check (d between -365 and 730),
  housing text not null default '' check (housing in ('', 'own', 'sober', 'unstable', 'none', 'facility')),
  work text not null default '' check (work in ('', 'ft', 'pt', 'school', 'looking', 'not', 'unable', 'retired')),
  er text not null default '' check (er in ('', 'yes', 'no')),
  legal text not null default '' check (legal in ('', 'yes', 'no')),
  readmit text not null default '' check (readmit in ('', 'yes', 'no')),
  updated_at timestamptz not null default now(),
  primary key (member_id, d)
);
alter table public.member_life enable row level security;
drop policy if exists "member life: read own" on public.member_life;
create policy "member life: read own" on public.member_life for select to authenticated
  using (member_id in (select id from public.org_members where user_id = (select auth.uid())));
revoke insert, update, delete on public.member_life from authenticated, anon;

create or replace function public.save_member_life(p_rows jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); mid uuid; n int := 0; r jsonb;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select id into mid from public.org_members where user_id = uid and left_at is null and consent_version >= 3;
  if mid is null then return 0; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 60 then raise exception 'bad rows' using errcode = '22023'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if (r->>'d') is null or (r->>'d')::int not between -365 and 730 then continue; end if;
    begin
      insert into public.member_life (member_id, d, housing, work, er, legal, readmit)
      values (mid, (r->>'d')::int, coalesce(r->>'housing', ''), coalesce(r->>'work', ''), coalesce(r->>'er', ''), coalesce(r->>'legal', ''), coalesce(r->>'readmit', ''))
      on conflict (member_id, d) do update set housing = excluded.housing, work = excluded.work, er = excluded.er,
        legal = excluded.legal, readmit = excluded.readmit, updated_at = now();
      n := n + 1;
    exception when check_violation then null; -- an unknown answer is skipped, not stored
    end;
  end loop;
  return n;
end $$;

-- ============================================================================================ event check-in
alter table public.org_events add column if not exists checkin_code text unique;
create table if not exists public.org_checkins (
  event_id uuid not null references public.org_events(id) on delete cascade,
  member_id uuid not null references public.org_members(id) on delete cascade,
  at timestamptz not null default now(),
  primary key (event_id, member_id)
);
alter table public.org_checkins enable row level security;
revoke all on public.org_checkins from authenticated, anon;

create or replace function public.org_event_code(p_org uuid, p_event uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  if not public.is_org_manager(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  select checkin_code into c from public.org_events where id = p_event and org_id = p_org;
  if not found then raise exception 'event not found' using errcode = 'P0002'; end if;
  if c is null then
    c := upper(substr(encode(extensions.gen_random_bytes(8), 'hex'), 1, 10));
    update public.org_events set checkin_code = c where id = p_event;
  end if;
  return c;
end $$;

-- An alum checks in by scanning the event's code: from 3 hours before it starts to 8 hours after.
create or replace function public.alumni_checkin(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.org_members; e record; already boolean;
begin
  m := public.my_member();
  if m.id is null then raise exception 'not enrolled' using errcode = '42501'; end if;
  select id, title, starts_at, cancelled, org_id into e from public.org_events where checkin_code = upper(btrim(coalesce(p_code, '')));
  if e.id is null or e.org_id <> m.org_id then raise exception 'code not found' using errcode = 'P0002'; end if;
  if e.cancelled then raise exception 'event cancelled' using errcode = 'P0001'; end if;
  if now() < e.starts_at - interval '3 hours' or now() > e.starts_at + interval '8 hours' then raise exception 'not open' using errcode = 'P0001'; end if;
  already := exists (select 1 from public.org_checkins where event_id = e.id and member_id = m.id);
  insert into public.org_checkins (event_id, member_id) values (e.id, m.id) on conflict do nothing;
  return jsonb_build_object('event_id', e.id, 'title', e.title, 'starts_at', e.starts_at, 'already', already);
end $$;

-- ============================================================================================ consent 3, leaving
create or replace function public.leave_org() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); oid uuid; mid uuid;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select org_id, id into oid, mid from public.org_members where user_id = uid and left_at is null;
  delete from public.member_days where member_id = mid;
  delete from public.member_barc where member_id = mid;
  delete from public.member_life where member_id = mid;
  delete from public.org_alert_acks where member_id = mid;
  delete from public.org_group_members where member_id = mid;
  delete from public.org_rsvps where member_id = mid;
  delete from public.org_checkins where member_id = mid;
  update public.org_members set left_at = now(), identified = false, alerts = false where id = mid;
  if oid is not null then
    update public.postcards set status = 'hidden' where owner_id = uid and source = 'program' and org_id = oid and delivered_at is null;
  end if;
end $$;

-- ============================================================================================ report
-- Event check-ins in the coordinators' view.
create or replace function public.org_hub(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_org_staff(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'groups', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'area', g.area, 'active', g.active,
        'members', (select count(*) from public.org_group_members x join public.org_members m on m.id = x.member_id and m.left_at is null where x.group_id = g.id),
        'named', coalesce((select jsonb_agg(coalesce(nullif(btrim(pr.first_name), ''), 'Alum') order by pr.first_name) from public.org_group_members x
            join public.org_members m on m.id = x.member_id and m.left_at is null and m.identified left join public.profiles pr on pr.id = m.user_id where x.group_id = g.id), '[]'::jsonb))
        order by g.name) from public.org_groups g where g.org_id = p_org), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'details', e.details, 'starts_at', e.starts_at, 'location', e.location,
        'online_url', e.online_url, 'cancelled', e.cancelled, 'program_id', e.program_id, 'group_id', e.group_id,
        'going', (select count(*) from public.org_rsvps r join public.org_members m on m.id = r.member_id and m.left_at is null where r.event_id = e.id and r.status = 'going'),
        'maybe', (select count(*) from public.org_rsvps r join public.org_members m on m.id = r.member_id and m.left_at is null where r.event_id = e.id and r.status = 'maybe'),
        'named_going', coalesce((select jsonb_agg(coalesce(nullif(btrim(pr.first_name), ''), 'Alum')) from public.org_rsvps r
            join public.org_members m on m.id = r.member_id and m.left_at is null and m.identified left join public.profiles pr on pr.id = m.user_id where r.event_id = e.id and r.status = 'going'), '[]'::jsonb),
        'checked_in', (select count(*) from public.org_checkins c join public.org_members m on m.id = c.member_id and m.left_at is null where c.event_id = e.id),
        'named_checked_in', coalesce((select jsonb_agg(coalesce(nullif(btrim(pr.first_name), ''), 'Alum')) from public.org_checkins c
            join public.org_members m on m.id = c.member_id and m.left_at is null and m.identified left join public.profiles pr on pr.id = m.user_id where c.event_id = e.id), '[]'::jsonb),
        'checkin_code', e.checkin_code)
        order by e.starts_at desc) from (select * from public.org_events where org_id = p_org order by starts_at desc limit 50) e), '[]'::jsonb),
    'posts', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'body', p.body, 'author', p.author_label, 'created_at', p.created_at,
        'audience', case when p.group_id is not null then (select name from public.org_groups where id = p.group_id) when p.program_id is not null then (select name from public.org_programs where id = p.program_id) || ' alumni' else 'All alumni' end)
        order by p.created_at desc) from (select * from public.org_posts where org_id = p_org order by created_at desc limit 50) p), '[]'::jsonb),
    'threads', coalesce((select jsonb_agg(t order by (t->>'urgent')::int desc, t->>'last_at' desc nulls last) from (
        select jsonb_build_object('member_id', m.id, 'first_name', coalesce(nullif(btrim(pr.first_name), ''), 'Alum'),
          'last_at', (select max(d.created_at) from public.org_dms d where d.member_id = m.id),
          'last', (select d.body from public.org_dms d where d.member_id = m.id order by d.created_at desc limit 1),
          'waiting', (select count(*) from public.org_dms d where d.member_id = m.id and not d.from_staff
                        and d.created_at > coalesce((select max(s.created_at) from public.org_dms s where s.member_id = m.id and s.from_staff), 'epoch')),
          'urgent', (select count(*) from public.org_dms d where d.member_id = m.id and not d.from_staff and d.urgent
                        and d.created_at > coalesce((select max(s.created_at) from public.org_dms s where s.member_id = m.id and s.from_staff), 'epoch'))) as t
        from public.org_members m left join public.profiles pr on pr.id = m.user_id
        where m.org_id = p_org and m.left_at is null and m.identified) z), '[]'::jsonb)
  );
end $$;

-- The report, split so the monthly email job (service role) can build it: org_report checks the caller is staff,
-- org_report_core does the work and can't be called from the app. Now with life outcomes.
create or replace function public.org_report_core(p_org uuid, p_program uuid default null, p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  k constant int := 11;
  res jsonb;
begin
  with cohort as (
    select m.id, (current_date - m.discharged_on) as elapsed, m.consent_version,
           greatest(0, (m.consented_at at time zone 'utc')::date - m.discharged_on) as joined_d,
           (m.consented_at at time zone 'utc')::date - m.discharged_on as joined_raw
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
    from ms join cohort c on c.elapsed >= ms.m and c.joined_d <= ms.m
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
  ),
  -- Aftercare: only members who agreed to share appointments (consent version 2 or later).
  aft as (
    select c.id, c.elapsed, c.joined_d,
      (select min(x.d) from public.member_days x where x.member_id = c.id and x.appts_went > 0) as first_went,
      (select coalesce(sum(x.appts_went), 0) from public.member_days x where x.member_id = c.id and x.d between 0 and 30) as went30,
      (select coalesce(sum(x.appts_due), 0) from public.member_days x where x.member_id = c.id and x.d between 0 and 90) as due90,
      (select coalesce(sum(x.appts_went), 0) from public.member_days x where x.member_id = c.id and x.d between 0 and 90) as went90
    from cohort c where c.consent_version >= 2
  ),
  fu as (
    select
      count(*) filter (where elapsed >= 7 and joined_d <= 0) as n7,
      count(*) filter (where elapsed >= 7 and joined_d <= 0 and first_went between 0 and 7) as y7,
      count(*) filter (where elapsed >= 30 and joined_d <= 7) as n30,
      count(*) filter (where elapsed >= 30 and joined_d <= 7 and first_went between 0 and 30) as y30,
      count(*) filter (where elapsed >= 30 and joined_d <= 7 and went30 >= 2) as e30,
      count(*) filter (where due90 > 0) as att_n,
      coalesce(sum(due90), 0) as due90, coalesce(sum(went90), 0) as went90
    from aft
  ),
  -- Medication continuity: on medication in the first two weeks after discharge, still taking 80%+ of doses in days 151–180.
  medc as (
    select c.id,
      exists (select 1 from public.member_days x where x.member_id = c.id and x.d between 0 and 14 and x.doses_due > 0) as on_meds,
      (select case when sum(x.doses_due) > 0 then sum(x.doses_taken)::numeric / sum(x.doses_due) end from public.member_days x where x.member_id = c.id and x.d between 151 and 180) as late
    from cohort c where c.elapsed >= 180 and c.joined_d <= 14
  ),
  mc as (select count(*) filter (where on_meds) as n, count(*) filter (where on_meds and late >= 0.8) as y from medc),
  -- Recovery capital (BARC-10 totals).
  caps as (select b.member_id, b.d, b.score from public.member_barc b join cohort c on c.id = b.member_id where c.consent_version >= 2),
  base as (select distinct on (member_id) member_id, score from caps where d <= 30 order by member_id, d),
  rcm as (select * from (values (90, 15), (180, 30), (365, 30)) v(m, w)),
  at_m as (
    select rcm.m, z.member_id, z.score from rcm
    cross join lateral (select distinct on (c.member_id) c.member_id, c.score from caps c where c.d between rcm.m - rcm.w and rcm.m + rcm.w order by c.member_id, abs(c.d - rcm.m)) z
  ),
  rc_rows as (
    select rcm.m, count(a.member_id) as n, avg(a.score) as mean, count(*) filter (where a.score >= 47) as hi,
      count(b.member_id) as paired, avg(a.score - b.score) filter (where b.member_id is not null) as chg,
      count(*) filter (where b.member_id is not null and a.score > b.score) as up
    from rcm left join at_m a on a.m = rcm.m left join base b on b.member_id = a.member_id
    group by rcm.m
  ),
  -- Response: discharges staff entered, against enrollments, by month.
  dm as (
    select month, sum(n) as n from public.org_discharges
     where org_id = p_org and (p_program is null or program_id = p_program)
       and (p_from is null or month >= date_trunc('month', p_from)::date) and (p_to is null or month <= p_to)
     group by month
  ),
  em as (
    select date_trunc('month', m.discharged_on)::date as month, count(*) as n from public.org_members m
     where m.org_id = p_org and (p_program is null or m.program_id = p_program) and m.discharged_on <= current_date
     group by 1
  ),
  resp as (select dm.month, dm.n as discharged, coalesce(em.n, 0) as enrolled from dm left join em on em.month = dm.month),
  -- Life outcomes (consent version 3): housing, work or school, ER or hospital, legal trouble, treatment stays.
  lives as (select l.* from public.member_life l join cohort c on c.id = l.member_id where c.consent_version >= 3),
  lbase as (select distinct on (member_id) * from lives where d <= 30 order by member_id, d),
  lat as (
    select 0 as m, b.* from lbase b
    union all
    select rcm.m, z.* from rcm cross join lateral (
      select distinct on (l.member_id) l.* from lives l where l.d between rcm.m - rcm.w and rcm.m + rcm.w order by l.member_id, abs(l.d - rcm.m)) z
  ),
  life_rows as (
    select m.m,
      count(lat.member_id) as n,
      count(*) filter (where lat.housing in ('own', 'sober')) as h_yes, count(*) filter (where lat.housing <> '') as h_n,
      count(*) filter (where lat.work in ('ft', 'pt', 'school')) as w_yes, count(*) filter (where lat.work <> '') as w_n,
      count(*) filter (where lat.er = 'yes') as er_yes, count(*) filter (where lat.er <> '') as er_n,
      count(*) filter (where lat.legal = 'yes') as lg_yes, count(*) filter (where lat.legal <> '') as lg_n,
      count(*) filter (where lat.readmit = 'yes') as rd_yes, count(*) filter (where lat.readmit <> '') as rd_n
    from (values (0), (90), (180), (365)) m(m) left join lat on lat.m = m.m
    group by m.m
  ),
  timing as (
    select count(*) as n,
      count(*) filter (where joined_raw <= 0) as before,
      count(*) filter (where joined_raw between 1 and 30) as d30,
      count(*) filter (where joined_raw between 31 and 90) as d90,
      count(*) filter (where joined_raw > 90) as later
    from cohort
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
    'seven3_pct', (select case when n >= k then round(100.0 * three / n) end from sev),
    'aftercare', (select jsonb_build_object(
        'n7', case when n7 >= k then n7 end, 'fu7', case when n7 >= k then round(100.0 * y7 / n7) end,
        'n30', case when n30 >= k then n30 end, 'fu30', case when n30 >= k then round(100.0 * y30 / n30) end,
        'engaged30', case when n30 >= k then round(100.0 * e30 / n30) end,
        'att_n', case when att_n >= k then att_n end, 'attend90', case when att_n >= k and due90 > 0 then round(100.0 * went90 / due90) end) from fu),
    'med_continuity', (select jsonb_build_object('n', case when n >= k then n end, 'pct', case when n >= k then round(100.0 * y / n) end) from mc),
    'capital', jsonb_build_object(
      'baseline', (select jsonb_build_object('n', case when count(*) >= k then count(*) end, 'mean', case when count(*) >= k then round(avg(score), 1) end,
          'hi', case when count(*) >= k then round(100.0 * count(*) filter (where score >= 47) / count(*)) end) from base),
      'answered_pct', (select case when (select count(*) from cohort where consent_version >= 2) >= k then round(100.0 * count(*) / (select count(*) from cohort where consent_version >= 2)) end from base),
      'at', (select jsonb_agg(jsonb_build_object('day', m, 'n', case when n >= k then n end,
          'mean', case when n >= k then round(mean, 1) end, 'hi', case when n >= k then round(100.0 * hi / n) end,
          'paired', case when paired >= k then paired end, 'change', case when paired >= k then round(chg, 1) end,
          'improved', case when paired >= k then round(100.0 * up / paired) end) order by m) from rc_rows)),
    'response', jsonb_build_object(
      'months', (select coalesce(jsonb_agg(jsonb_build_object('month', to_char(month, 'YYYY-MM'), 'discharged', discharged,
          'enrolled', case when enrolled >= k then enrolled end,
          'pct', case when enrolled >= k and discharged > 0 then round(100.0 * enrolled / discharged) end) order by month), '[]'::jsonb) from resp),
      'discharged', (select coalesce(sum(discharged), 0) from resp),
      'enrolled', (select case when coalesce(sum(enrolled), 0) >= k then sum(enrolled) end from resp),
      'pct', (select case when coalesce(sum(enrolled), 0) >= k and sum(discharged) > 0 then round(100.0 * sum(enrolled) / sum(discharged)) end from resp)),
    'life', (select jsonb_agg(jsonb_build_object('day', m, 'n', case when n >= k then n end,
        'housing', case when h_n >= k then round(100.0 * h_yes / h_n) end,
        'work', case when w_n >= k then round(100.0 * w_yes / w_n) end,
        'er', case when er_n >= k then round(100.0 * er_yes / er_n) end,
        'legal', case when lg_n >= k then round(100.0 * lg_yes / lg_n) end,
        'readmit', case when rd_n >= k then round(100.0 * rd_yes / rd_n) end) order by m) from life_rows),
    'timing', (select jsonb_build_object('n', case when n >= k then n end,
        'before', case when n >= k then round(100.0 * before / n) end, 'd30', case when n >= k then round(100.0 * d30 / n) end,
        'd90', case when n >= k then round(100.0 * d90 / n) end, 'later', case when n >= k then round(100.0 * later / n) end) from timing)
  ) into res;
  return res;
end $$;

create or replace function public.org_report(p_org uuid, p_program uuid default null, p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_org_staff(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  return public.org_report_core(p_org, p_program, p_from, p_to);
end $$;

-- ============================================================================================ grants
revoke execute on function public.org_report_core(uuid, uuid, date, date) from public, anon, authenticated;
grant execute on function public.org_report_core(uuid, uuid, date, date) to service_role;
revoke execute on function public.plus_status(), public.plus_hardship(), public.admin_crashes(), public.coach_invite(text, text[]), public.my_coaches(),
  public.coach_set_fields(uuid, text[]), public.coach_end(uuid), public.coach_cancel(uuid), public.save_share_days(jsonb), public.coach_accept(text),
  public.coach_people(), public.coach_view(uuid), public.org_recipients(uuid), public.org_recipient_set(uuid, text, boolean), public.org_archive(uuid),
  public.org_archive_get(uuid, uuid), public.save_member_life(jsonb), public.org_event_code(uuid, uuid), public.alumni_checkin(text) from public, anon;
grant execute on function public.plus_status(), public.plus_hardship(), public.admin_crashes(), public.coach_invite(text, text[]), public.my_coaches(),
  public.coach_set_fields(uuid, text[]), public.coach_end(uuid), public.coach_cancel(uuid), public.save_share_days(jsonb), public.coach_accept(text),
  public.coach_people(), public.coach_view(uuid), public.org_recipients(uuid), public.org_recipient_set(uuid, text, boolean), public.org_archive(uuid),
  public.org_archive_get(uuid, uuid), public.save_member_life(jsonb), public.org_event_code(uuid, uuid), public.alumni_checkin(text) to authenticated;
-- Errors can happen before sign-in.
revoke execute on function public.report_crash(jsonb) from public;
grant execute on function public.report_crash(jsonb) to anon, authenticated;
