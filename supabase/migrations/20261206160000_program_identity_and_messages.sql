-- 1. Anonymity is each member's choice. Off by default: the person is one of the group totals only. When a member
--    turns it on ("Let my program see me by name"), that program's staff can see their first name and the same
--    summaries that feed the totals (never journal, letters, notes or anything they write), and can send them
--    messages directly. Turning it off takes effect at once.
-- 2. Program staff (managers) can send messages of support: to everyone in the program (anonymous members get them
--    too, without anyone learning who they are) or to one member who shares their name. Three kinds, the same as
--    family messages: a support postcard (arrives on a day they keep), a milestone letter (opens at a day count),
--    or a message for hard moments (in Support).

alter table public.org_members add column if not exists identified boolean not null default false;
alter table public.org_members add column if not exists identified_at timestamptz;

alter table public.postcards drop constraint if exists postcards_source_check;
alter table public.postcards add constraint postcards_source_check check (source in ('person', 'community', 'program'));
alter table public.postcards add column if not exists org_id uuid references public.orgs(id) on delete set null;
alter table public.postcards add column if not exists sender_label text check (sender_label is null or char_length(sender_label) <= 80);
create index if not exists postcards_org_idx on public.postcards (org_id) where org_id is not null;

create table public.org_messages (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  program_id uuid references public.org_programs(id) on delete set null,
  member_id uuid references public.org_members(id) on delete set null,
  sent_by uuid references auth.users(id) on delete set null,
  purpose text not null check (purpose in ('postcard', 'milestone', 'hard_moment')),
  open_at_days int check (open_at_days between 1 and 730),
  sender_label text not null,
  body text not null,
  recipients int not null default 0,
  created_at timestamptz not null default now()
);
create index org_messages_org_idx on public.org_messages (org_id, created_at desc);
alter table public.org_messages enable row level security;
revoke all on public.org_messages from authenticated, anon;

create or replace function public.my_org() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'member_id', m.id, 'org_id', o.id, 'name', o.name, 'short_name', o.short_name, 'program', p.name,
    'color_primary', o.color_primary, 'color_accent', o.color_accent, 'logo_path', o.logo_path,
    'discharged_on', m.discharged_on, 'consented_at', m.consented_at, 'identified', m.identified)
  from public.org_members m
  join public.orgs o on o.id = m.org_id
  join public.org_programs p on p.id = m.program_id
  where m.user_id = (select auth.uid()) and m.left_at is null
  limit 1
$$;

-- The member's own switch.
create or replace function public.set_org_identified(p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  update public.org_members set identified = coalesce(p_on, false), identified_at = case when p_on then now() end
   where user_id = uid and left_at is null;
  return public.my_org();
end $$;

-- Leaving stops the program's messages that haven't reached the person yet (what already arrived stays theirs).
create or replace function public.leave_org() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); oid uuid;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select org_id into oid from public.org_members where user_id = uid and left_at is null;
  delete from public.member_days where member_id in (select id from public.org_members where user_id = uid and left_at is null);
  update public.org_members set left_at = now(), identified = false where user_id = uid and left_at is null;
  if oid is not null then
    update public.postcards set status = 'hidden' where owner_id = uid and source = 'program' and org_id = oid and delivered_at is null;
  end if;
end $$;

create or replace function public.is_org_manager(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.org_staff where org_id = p_org and user_id = (select auth.uid()) and role = 'manager')
      or exists (select 1 from public.admins where user_id = (select auth.uid()))
$$;
revoke execute on function public.is_org_manager(uuid) from public, anon, authenticated;

-- Members who chose to be seen by name, with their recent progress from the same daily summaries.
create or replace function public.org_people(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_org_staff(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(row_to_json(z) order by z.first_name, z.member_id) from (
      select m.id as member_id,
        coalesce(nullif(btrim(pr.first_name), ''), 'Alum') as first_name,
        p.name as program, m.discharged_on, (current_date - m.discharged_on) as days_since_discharge,
        m.last_seen,
        (select max(x.d) from public.member_days x where x.member_id = m.id and x.checked_in) as last_checkin_d,
        (select max(x.d) from public.member_days x where x.member_id = m.id and x.lapse) as last_return_d,
        (select count(*) from public.member_days x where x.member_id = m.id and x.checked_in and x.d > (current_date - m.discharged_on) - 7) as checkins_7,
        (select coalesce(sum(x.meetings), 0) from public.member_days x where x.member_id = m.id and x.d > (current_date - m.discharged_on) - 7) as meetings_7,
        (select case when sum(x.plan_due) > 0 then round(100.0 * sum(x.plan_done) / sum(x.plan_due)) end from public.member_days x where x.member_id = m.id and x.d > (current_date - m.discharged_on) - 7) as plan_7
      from public.org_members m
      join public.org_programs p on p.id = m.program_id
      left join public.profiles pr on pr.id = m.user_id
      where m.org_id = p_org and m.left_at is null and m.identified
    ) z), '[]'::jsonb);
end $$;

-- Send a message from the program: to everyone (optionally one program) or to one member who shares their name.
create or replace function public.org_send(p_org uuid, p_program uuid, p_member uuid, p_purpose text, p_open_at int, p_sender text, p_body text) returns int
language plpgsql security definer set search_path = '' as $$
declare n int := 0; sender text := btrim(coalesce(p_sender, '')); body text := btrim(coalesce(p_body, ''));
begin
  if not public.is_org_manager(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_purpose not in ('postcard', 'milestone', 'hard_moment') then raise exception 'bad kind' using errcode = '22023'; end if;
  if p_purpose = 'milestone' and (p_open_at is null or p_open_at not in (30, 60, 90, 180, 270, 365)) then raise exception 'choose a milestone' using errcode = '22023'; end if;
  if char_length(body) < 1 or char_length(body) > 1000 then raise exception 'message length' using errcode = '22023'; end if;
  if char_length(sender) < 2 or char_length(sender) > 80 then raise exception 'sender length' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('org_send:' || p_org::text));
  if (select count(*) from public.org_messages where org_id = p_org and created_at > now() - interval '1 day') >= 50 then
    raise exception 'daily limit reached' using errcode = 'P0001';
  end if;
  if p_member is not null then
    if not exists (select 1 from public.org_members where id = p_member and org_id = p_org and left_at is null and identified) then
      raise exception 'member not available' using errcode = 'P0002';
    end if;
  end if;
  insert into public.postcards (owner_id, contributor_id, source, kind, body, purpose, open_at_days, tier, status, org_id, sender_label)
  select m.user_id, null, 'program', 'text', body, p_purpose, case when p_purpose = 'milestone' then p_open_at end, 'm', 'ready', p_org, sender
    from public.org_members m
   where m.org_id = p_org and m.left_at is null
     and (p_member is null or m.id = p_member)
     and (p_program is null or m.program_id = p_program);
  get diagnostics n = row_count;
  insert into public.org_messages (org_id, program_id, member_id, sent_by, purpose, open_at_days, sender_label, body, recipients)
  values (p_org, p_program, p_member, (select auth.uid()), p_purpose, case when p_purpose = 'milestone' then p_open_at end, sender, body, n);
  return n;
end $$;

-- What the program has sent (for its staff).
create or replace function public.org_sent(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_org_staff(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', g.id, 'purpose', g.purpose, 'open_at_days', g.open_at_days, 'sender_label', g.sender_label, 'body', g.body,
      'recipients', g.recipients, 'created_at', g.created_at,
      'to', case when g.member_id is not null then coalesce((select nullif(btrim(pr.first_name), '') from public.org_members m left join public.profiles pr on pr.id = m.user_id where m.id = g.member_id and m.identified), 'One alum')
                 when g.program_id is not null then (select name from public.org_programs where id = g.program_id) || ' alumni'
                 else 'All alumni' end)
      order by g.created_at desc)
    from (select * from public.org_messages where org_id = p_org order by created_at desc limit 100) g), '[]'::jsonb);
end $$;

-- Staff need to know their own role (managers send messages).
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

revoke execute on function public.set_org_identified(boolean), public.org_people(uuid), public.org_send(uuid, uuid, uuid, text, int, text, text), public.org_sent(uuid) from public, anon;
grant execute on function public.set_org_identified(boolean), public.org_people(uuid), public.org_send(uuid, uuid, uuid, text, int, text, text), public.org_sent(uuid) to authenticated;
