-- Aftercare, recovery capital, response rates, plan suggestions, "Reach my program" and opt-in outreach alerts.
--
-- Consent: what's shared with a program grows (treatment appointments kept, the recovery capital total), so the
-- consent text is now version 2. Members who agreed to version 1 keep sharing exactly what they agreed to: the new
-- fields are stored only for members on version 2 or later, until they agree to the new text in the app.

-- ------------------------------------------------------------------------------------------------ tables

alter table public.member_days add column if not exists appts_due smallint not null default 0;
alter table public.member_days add column if not exists appts_went smallint not null default 0;

-- Recovery capital (BARC-10) totals, 10–60, by day since discharge. Negative days: taken before discharge (a
-- baseline during treatment). Never the answers, only the total.
create table if not exists public.member_barc (
  member_id uuid not null references public.org_members(id) on delete cascade,
  d int not null check (d between -365 and 730),
  score smallint not null check (score between 10 and 60),
  updated_at timestamptz not null default now(),
  primary key (member_id, d)
);
alter table public.member_barc enable row level security;
drop policy if exists "member barc: read own" on public.member_barc;
create policy "member barc: read own" on public.member_barc for select to authenticated
  using (member_id in (select id from public.org_members where user_id = (select auth.uid())));
revoke insert, update, delete on public.member_barc from authenticated, anon;

-- Opt-in outreach: staff see a note to reach out if this member goes quiet or reports a return to use.
alter table public.org_members add column if not exists alerts boolean not null default false;
alter table public.org_members add column if not exists alerts_at timestamptz;

-- A center's support line, shown to its alumni in Support (anonymous or not).
alter table public.orgs add column if not exists support_phone text not null default '' check (char_length(support_phone) <= 30);
alter table public.orgs add column if not exists support_hours text not null default '' check (char_length(support_hours) <= 80);

-- "Reach my program": a message an alum marks as needing support soon.
alter table public.org_dms add column if not exists urgent boolean not null default false;

-- Plan suggestions a program offers its alumni (picked from, and adjusted, in the app's plan builder).
create table if not exists public.org_plan_items (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  program_id uuid references public.org_programs(id) on delete cascade,
  kind text not null check (kind in ('home', 'appt', 'svc', 'meetings')),
  title text not null check (char_length(btrim(title)) between 2 and 60),
  type text not null default '' check (char_length(type) <= 40),
  detail text not null default '' check (char_length(detail) <= 80),
  rep text check (rep is null or rep in ('once', 'weekly', 'twice', 'biweekly', 'monthly')),
  days smallint[] not null default '{}',
  time text not null default '' check (char_length(time) <= 12),
  target smallint check (target is null or target between 1 and 14),
  note text not null default '' check (char_length(note) <= 200),
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists org_plan_items_org_idx on public.org_plan_items (org_id);
alter table public.org_plan_items enable row level security;
revoke all on public.org_plan_items from authenticated, anon;

-- Discharges per program per month, entered by staff, so reports can show what share of discharges enrolled.
create table if not exists public.org_discharges (
  org_id uuid not null references public.orgs(id) on delete cascade,
  program_id uuid not null references public.org_programs(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  n int not null check (n between 0 and 100000),
  updated_at timestamptz not null default now(),
  primary key (org_id, program_id, month)
);
alter table public.org_discharges enable row level security;
revoke all on public.org_discharges from authenticated, anon;

-- Staff marking an outreach alert as handled.
create table if not exists public.org_alert_acks (
  member_id uuid not null references public.org_members(id) on delete cascade,
  kind text not null check (kind in ('quiet', 'returned')),
  key int not null,
  by_user uuid references auth.users(id) on delete set null,
  by_label text not null default '' check (char_length(by_label) <= 80),
  note text not null default '' check (char_length(note) <= 300),
  at timestamptz not null default now(),
  primary key (member_id, kind, key)
);
alter table public.org_alert_acks enable row level security;
revoke all on public.org_alert_acks from authenticated, anon;

-- ------------------------------------------------------------------------------------------------ members

create or replace function public.my_org() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'member_id', m.id, 'org_id', o.id, 'name', o.name, 'short_name', o.short_name, 'program', p.name,
    'color_primary', o.color_primary, 'color_accent', o.color_accent, 'logo_path', o.logo_path,
    'discharged_on', m.discharged_on, 'consented_at', m.consented_at, 'identified', m.identified,
    'consent_version', m.consent_version, 'alerts', m.alerts,
    'support_phone', o.support_phone, 'support_hours', o.support_hours)
  from public.org_members m
  join public.orgs o on o.id = m.org_id
  join public.org_programs p on p.id = m.program_id
  where m.user_id = (select auth.uid()) and m.left_at is null
  limit 1
$$;

-- Agree to a newer consent text (it only moves forward).
create or replace function public.org_consent(p_version int) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_version is null or p_version < 1 or p_version > 100 then raise exception 'bad version' using errcode = '22023'; end if;
  -- consented_at stays the enrollment date (reports count days from it); only the version moves.
  update public.org_members set consent_version = greatest(consent_version, p_version)
   where user_id = (select auth.uid()) and left_at is null;
  return public.my_org();
end $$;

-- Sharing your name off also turns outreach alerts off (staff can't reach out to someone they can't see).
create or replace function public.set_org_identified(p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  update public.org_members set identified = coalesce(p_on, false), identified_at = case when p_on then now() end,
         alerts = case when coalesce(p_on, false) then alerts else false end
   where user_id = uid and left_at is null;
  return public.my_org();
end $$;

create or replace function public.set_org_alerts(p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if coalesce(p_on, false) and not exists (select 1 from public.org_members where user_id = uid and left_at is null and identified) then
    raise exception 'share your name first' using errcode = '42501';
  end if;
  update public.org_members set alerts = coalesce(p_on, false), alerts_at = case when p_on then now() end
   where user_id = uid and left_at is null;
  return public.my_org();
end $$;

-- The phone's daily summaries. Appointment counts are kept only for members who agreed to consent version 2.
create or replace function public.save_member_days(p_rows jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); mid uuid; v2 boolean; n int := 0; r jsonb;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select id, consent_version >= 2 into mid, v2 from public.org_members where user_id = uid and left_at is null;
  if mid is null then return 0; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 800 then raise exception 'bad rows' using errcode = '22023'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if (r->>'d') is null or (r->>'d')::int not between 0 and 730 then continue; end if;
    insert into public.member_days as t (member_id, d, checked_in, lapse, kept, meetings, plan_due, plan_done, doses_due, doses_taken, rides, ride_before, ride_after, seven, appts_due, appts_went, updated_at)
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
      case when v2 then least(greatest(coalesce((r->>'appts_due')::int, 0), 0), 10) else 0 end,
      case when v2 then least(greatest(coalesce((r->>'appts_went')::int, 0), 0), least(greatest(coalesce((r->>'appts_due')::int, 0), 0), 10)) else 0 end,
      now())
    on conflict (member_id, d) do update set
      checked_in = excluded.checked_in, lapse = excluded.lapse, kept = excluded.kept, meetings = excluded.meetings,
      plan_due = excluded.plan_due, plan_done = excluded.plan_done, doses_due = excluded.doses_due, doses_taken = excluded.doses_taken,
      rides = excluded.rides, ride_before = excluded.ride_before, ride_after = excluded.ride_after, seven = excluded.seven,
      appts_due = excluded.appts_due, appts_went = excluded.appts_went, updated_at = now();
    n := n + 1;
  end loop;
  update public.org_members set last_seen = now() where id = mid;
  return n;
end $$;

-- Recovery capital totals (consent version 2 or later only).
create or replace function public.save_member_barc(p_rows jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); mid uuid; n int := 0; r jsonb;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select id into mid from public.org_members where user_id = uid and left_at is null and consent_version >= 2;
  if mid is null then return 0; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 60 then raise exception 'bad rows' using errcode = '22023'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if (r->>'d') is null or (r->>'d')::int not between -365 and 730 or (r->>'score') is null or (r->>'score')::int not between 10 and 60 then continue; end if;
    insert into public.member_barc (member_id, d, score) values (mid, (r->>'d')::int, (r->>'score')::int)
    on conflict (member_id, d) do update set score = excluded.score, updated_at = now();
    n := n + 1;
  end loop;
  return n;
end $$;

-- Leaving: everything shared is deleted (now including recovery capital and alert notes).
create or replace function public.leave_org() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); oid uuid; mid uuid;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select org_id, id into oid, mid from public.org_members where user_id = uid and left_at is null;
  delete from public.member_days where member_id = mid;
  delete from public.member_barc where member_id = mid;
  delete from public.org_alert_acks where member_id = mid;
  delete from public.org_group_members where member_id = mid;
  delete from public.org_rsvps where member_id = mid;
  update public.org_members set left_at = now(), identified = false, alerts = false where id = mid;
  if oid is not null then
    update public.postcards set status = 'hidden' where owner_id = uid and source = 'program' and org_id = oid and delivered_at is null;
  end if;
end $$;

-- The program's plan suggestions for this member (all programs' and their own program's).
create or replace function public.member_plan_items() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.org_members;
begin
  m := public.my_member();
  if m.id is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'kind', i.kind, 'title', i.title, 'type', i.type, 'detail', i.detail,
      'rep', i.rep, 'days', to_jsonb(i.days), 'time', i.time, 'target', i.target, 'note', i.note) order by i.sort, i.created_at)
    from public.org_plan_items i where i.org_id = m.org_id and i.active and (i.program_id is null or i.program_id = m.program_id)), '[]'::jsonb);
end $$;

-- "Reach my program": the same conversation, marked as needing support soon. Returns the message id.
drop function if exists public.alumni_message(text);
create or replace function public.alumni_message(p_body text, p_urgent boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare m public.org_members; b text := btrim(coalesce(p_body, '')); mid uuid;
begin
  m := public.my_member();
  if m.id is null then raise exception 'not enrolled' using errcode = '42501'; end if;
  if not m.identified then raise exception 'share your name first' using errcode = '42501'; end if;
  if char_length(b) < 1 or char_length(b) > 2000 then raise exception 'message length' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('alumni_message:' || m.id::text));
  if (select count(*) from public.org_dms where member_id = m.id and not from_staff and created_at > now() - interval '1 day') >= 30 then
    raise exception 'daily limit reached' using errcode = 'P0001';
  end if;
  insert into public.org_dms (member_id, from_staff, sender_id, sender_label, body, urgent)
  values (m.id, false, (select auth.uid()), '', b, coalesce(p_urgent, false)) returning id into mid;
  return mid;
end $$;

-- ------------------------------------------------------------------------------------------------ staff

create or replace function public.my_staff_orgs() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', o.id, 'name', o.name, 'short_name', o.short_name, 'color_primary', o.color_primary, 'color_accent', o.color_accent,
    'logo_path', o.logo_path, 'support_phone', o.support_phone, 'support_hours', o.support_hours,
    'role', coalesce((select s.role from public.org_staff s where s.org_id = o.id and s.user_id = (select auth.uid())), 'admin'),
    'programs', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name,
        'codes', coalesce((select jsonb_agg(k.code order by k.created_at) from public.org_codes k where k.program_id = p.id and k.active), '[]'::jsonb))
        order by p.created_at) from public.org_programs p where p.org_id = o.id), '[]'::jsonb)
  ) order by o.name), '[]'::jsonb)
  from public.orgs o
  where o.active and public.is_org_staff(o.id)
$$;

create or replace function public.org_settings_save(p_org uuid, p_phone text, p_hours text) returns void
language plpgsql security definer set search_path = '' as $$
declare ph text := btrim(coalesce(p_phone, ''));
begin
  if not public.is_org_manager(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  if ph <> '' and ph !~ '^[0-9+()\-. ]{7,30}$' then raise exception 'bad phone' using errcode = '22023'; end if;
  update public.orgs set support_phone = ph, support_hours = left(btrim(coalesce(p_hours, '')), 80) where id = p_org;
end $$;

create or replace function public.org_plan_items_list(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_org_staff(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'program_id', i.program_id, 'kind', i.kind, 'title', i.title, 'type', i.type,
      'detail', i.detail, 'rep', i.rep, 'days', to_jsonb(i.days), 'time', i.time, 'target', i.target, 'note', i.note, 'sort', i.sort, 'active', i.active)
      order by i.sort, i.created_at) from public.org_plan_items i where i.org_id = p_org), '[]'::jsonb);
end $$;

create or replace function public.org_plan_item_save(p_org uuid, p_id uuid, p_program uuid, p_kind text, p_title text, p_type text, p_detail text,
  p_rep text, p_days smallint[], p_time text, p_target smallint, p_note text, p_active boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare iid uuid := p_id;
begin
  if not public.is_org_manager(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_program is not null and not exists (select 1 from public.org_programs where id = p_program and org_id = p_org) then raise exception 'bad program' using errcode = '22023'; end if;
  if p_days is not null and exists (select 1 from unnest(p_days) d where d not between 0 and 6) then raise exception 'bad days' using errcode = '22023'; end if;
  if p_kind = 'appt' and (p_rep is null or (p_rep = 'weekly' and coalesce(array_length(p_days, 1), 0) <> 1) or (p_rep = 'twice' and coalesce(array_length(p_days, 1), 0) <> 2)) then
    raise exception 'choose how often and the days' using errcode = '22023';
  end if;
  if p_kind = 'meetings' and p_target is null then raise exception 'choose how many' using errcode = '22023'; end if;
  if iid is null then
    insert into public.org_plan_items (org_id, program_id, kind, title, type, detail, rep, days, time, target, note, sort)
    values (p_org, p_program, p_kind, btrim(p_title), btrim(coalesce(p_type, '')), btrim(coalesce(p_detail, '')), case when p_kind = 'appt' then p_rep end,
      coalesce(p_days, '{}'), btrim(coalesce(p_time, '')), case when p_kind = 'meetings' then p_target end, btrim(coalesce(p_note, '')),
      coalesce((select max(sort) + 1 from public.org_plan_items where org_id = p_org), 0))
    returning id into iid;
  else
    update public.org_plan_items set program_id = p_program, kind = p_kind, title = btrim(p_title), type = btrim(coalesce(p_type, '')), detail = btrim(coalesce(p_detail, '')),
      rep = case when p_kind = 'appt' then p_rep end, days = coalesce(p_days, '{}'), time = btrim(coalesce(p_time, '')),
      target = case when p_kind = 'meetings' then p_target end, note = btrim(coalesce(p_note, '')), active = coalesce(p_active, true)
     where id = iid and org_id = p_org;
    if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  end if;
  return iid;
end $$;

create or replace function public.org_plan_item_delete(p_org uuid, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_org_manager(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  delete from public.org_plan_items where id = p_id and org_id = p_org;
end $$;

create or replace function public.org_discharges_list(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_org_staff(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('program_id', x.program_id, 'month', to_char(x.month, 'YYYY-MM'), 'n', x.n) order by x.month desc)
    from public.org_discharges x where x.org_id = p_org), '[]'::jsonb);
end $$;

create or replace function public.org_discharges_save(p_org uuid, p_program uuid, p_month date, p_n int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_org_manager(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.org_programs where id = p_program and org_id = p_org) then raise exception 'bad program' using errcode = '22023'; end if;
  if p_month is null or p_month > current_date or p_month < current_date - 1100 then raise exception 'bad month' using errcode = '22023'; end if;
  if p_n is null then
    delete from public.org_discharges where org_id = p_org and program_id = p_program and month = date_trunc('month', p_month)::date;
    return;
  end if;
  insert into public.org_discharges (org_id, program_id, month, n) values (p_org, p_program, date_trunc('month', p_month)::date, p_n)
  on conflict (org_id, program_id, month) do update set n = excluded.n, updated_at = now();
end $$;

-- Coordinators' threads now say which are waiting with a request for support.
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
            join public.org_members m on m.id = r.member_id and m.left_at is null and m.identified left join public.profiles pr on pr.id = m.user_id where r.event_id = e.id and r.status = 'going'), '[]'::jsonb))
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

create or replace function public.org_thread(p_org uuid, p_member uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_org_staff(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.org_members where id = p_member and org_id = p_org and left_at is null and identified) then
    raise exception 'member not available' using errcode = 'P0002';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'from_staff', d.from_staff, 'sender', d.sender_label, 'body', d.body, 'created_at', d.created_at,
      'read', d.read_at is not null, 'urgent', d.urgent) order by d.created_at)
    from public.org_dms d where d.member_id = p_member), '[]'::jsonb);
end $$;

-- People who share their name: now with appointments kept and their latest recovery capital total.
create or replace function public.org_people(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_org_staff(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(row_to_json(z) order by z.first_name, z.member_id) from (
      select m.id as member_id,
        coalesce(nullif(btrim(pr.first_name), ''), 'Alum') as first_name,
        p.name as program, m.discharged_on, (current_date - m.discharged_on) as days_since_discharge,
        m.last_seen, m.alerts,
        (select max(x.d) from public.member_days x where x.member_id = m.id and x.checked_in) as last_checkin_d,
        (select max(x.d) from public.member_days x where x.member_id = m.id and x.lapse) as last_return_d,
        (select count(*) from public.member_days x where x.member_id = m.id and x.checked_in and x.d > (current_date - m.discharged_on) - 7) as checkins_7,
        (select coalesce(sum(x.meetings), 0) from public.member_days x where x.member_id = m.id and x.d > (current_date - m.discharged_on) - 7) as meetings_7,
        (select case when sum(x.plan_due) > 0 then round(100.0 * sum(x.plan_done) / sum(x.plan_due)) end from public.member_days x where x.member_id = m.id and x.d > (current_date - m.discharged_on) - 7) as plan_7,
        (select coalesce(sum(x.appts_went), 0) from public.member_days x where x.member_id = m.id and x.d > (current_date - m.discharged_on) - 30) as appts_went_30,
        (select coalesce(sum(x.appts_due), 0) from public.member_days x where x.member_id = m.id and x.d > (current_date - m.discharged_on) - 30) as appts_due_30,
        (select b.score from public.member_barc b where b.member_id = m.id order by b.d desc limit 1) as capital
      from public.org_members m
      join public.org_programs p on p.id = m.program_id
      left join public.profiles pr on pr.id = m.user_id
      where m.org_id = p_org and m.left_at is null and m.identified
    ) z), '[]'::jsonb);
end $$;

-- Outreach alerts: alumni who share their name AND turned alerts on, who haven't checked in for 7 days or who
-- reported a return to use in the last 7 days. Each can be marked as handled.
create or replace function public.org_alerts(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_org_staff(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(a order by (a->>'handled')::boolean, a->>'kind' desc, (a->>'days')::int desc) from (
    select jsonb_build_object('member_id', z.id, 'first_name', z.first_name, 'program', z.program, 'kind', k.kind, 'key', k.key, 'days', k.days,
      'handled', ack.at is not null, 'by', ack.by_label, 'at', ack.at, 'note', ack.note) as a
    from (
      select m.id, coalesce(nullif(btrim(pr.first_name), ''), 'Alum') as first_name, p.name as program,
        (current_date - m.discharged_on) as now_d,
        greatest(0, (coalesce(m.alerts_at, m.consented_at) at time zone 'utc')::date - m.discharged_on) as since_d,
        (select max(x.d) from public.member_days x where x.member_id = m.id and x.checked_in) as last_in,
        (select max(x.d) from public.member_days x where x.member_id = m.id and x.lapse and x.d >= (current_date - m.discharged_on) - 7) as ret
      from public.org_members m
      join public.org_programs p on p.id = m.program_id
      left join public.profiles pr on pr.id = m.user_id
      where m.org_id = p_org and m.left_at is null and m.identified and m.alerts and m.discharged_on <= current_date
    ) z
    cross join lateral (
      select 'returned'::text as kind, z.ret as key, z.now_d - z.ret as days where z.ret is not null
      union all
      select 'quiet', coalesce(z.last_in, -1), z.now_d - coalesce(z.last_in, z.since_d)
       where z.now_d - coalesce(z.last_in, z.since_d) >= 7
    ) k
    left join public.org_alert_acks ack on ack.member_id = z.id and ack.kind = k.kind and ack.key = k.key
  ) q), '[]'::jsonb);
end $$;

create or replace function public.org_alert_ack(p_org uuid, p_member uuid, p_kind text, p_key int, p_by text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_org_manager(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.org_members where id = p_member and org_id = p_org and left_at is null and identified and alerts) then
    raise exception 'member not available' using errcode = 'P0002';
  end if;
  insert into public.org_alert_acks (member_id, kind, key, by_user, by_label, note)
  values (p_member, p_kind, p_key, (select auth.uid()), left(btrim(coalesce(p_by, '')), 80), left(btrim(coalesce(p_note, '')), 300))
  on conflict (member_id, kind, key) do update set by_user = excluded.by_user, by_label = excluded.by_label, note = excluded.note, at = now();
end $$;

-- ------------------------------------------------------------------------------------------------ the report

-- The outcomes report, now with aftercare follow-through, recovery capital, medication continuity and response
-- rates. The 11-person floor applies to every figure.
create or replace function public.org_report(p_org uuid, p_program uuid default null, p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  k constant int := 11;
  res jsonb;
begin
  if not public.is_org_staff(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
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
    'timing', (select jsonb_build_object('n', case when n >= k then n end,
        'before', case when n >= k then round(100.0 * before / n) end, 'd30', case when n >= k then round(100.0 * d30 / n) end,
        'd90', case when n >= k then round(100.0 * d90 / n) end, 'later', case when n >= k then round(100.0 * later / n) end) from timing)
  ) into res;
  return res;
end $$;

-- ------------------------------------------------------------------------------------------------ grants

revoke execute on function public.org_consent(int), public.set_org_alerts(boolean), public.save_member_barc(jsonb), public.member_plan_items(),
  public.alumni_message(text, boolean), public.org_settings_save(uuid, text, text), public.org_plan_items_list(uuid),
  public.org_plan_item_save(uuid, uuid, uuid, text, text, text, text, text, smallint[], text, smallint, text, boolean),
  public.org_plan_item_delete(uuid, uuid), public.org_discharges_list(uuid), public.org_discharges_save(uuid, uuid, date, int),
  public.org_alerts(uuid), public.org_alert_ack(uuid, uuid, text, int, text, text) from public, anon;
grant execute on function public.org_consent(int), public.set_org_alerts(boolean), public.save_member_barc(jsonb), public.member_plan_items(),
  public.alumni_message(text, boolean), public.org_settings_save(uuid, text, text), public.org_plan_items_list(uuid),
  public.org_plan_item_save(uuid, uuid, uuid, text, text, text, text, text, smallint[], text, smallint, text, boolean),
  public.org_plan_item_delete(uuid, uuid), public.org_discharges_list(uuid), public.org_discharges_save(uuid, uuid, date, int),
  public.org_alerts(uuid), public.org_alert_ack(uuid, uuid, text, int, text, text) to authenticated;
