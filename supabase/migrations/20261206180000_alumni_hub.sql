-- Alumni community: a program's alumni coordinators (its managers) can post updates, run events with RSVPs, set up
-- regional alumni groups, and message alumni one to one.
--
-- Privacy rules, enforced here:
--  - Everyone enrolled sees the updates and events meant for them (all alumni, their program, or a group they joined).
--  - Staff see anonymous alumni only as counts (how many joined a group, how many are going). Names appear only for
--    alumni who chose "Let my program see me by name".
--  - One-to-one messages exist only between staff and an alum who shares their name. If they go back to anonymous,
--    staff can no longer see or add to the conversation; the alum keeps their copy.
--  - Alumni don't see each other: no member lists, no member-to-member messages.

create table public.org_groups (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 60),
  area text not null default '' check (char_length(area) <= 60),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index org_groups_org_idx on public.org_groups (org_id);

create table public.org_group_members (
  group_id uuid not null references public.org_groups(id) on delete cascade,
  member_id uuid not null references public.org_members(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, member_id)
);
create index org_group_members_member_idx on public.org_group_members (member_id);

create table public.org_posts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  program_id uuid references public.org_programs(id) on delete cascade,
  group_id uuid references public.org_groups(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  author_label text not null check (char_length(author_label) between 2 and 80),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  body text not null default '' check (char_length(body) <= 2000),
  created_at timestamptz not null default now()
);
create index org_posts_org_idx on public.org_posts (org_id, created_at desc);

create table public.org_events (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  program_id uuid references public.org_programs(id) on delete cascade,
  group_id uuid references public.org_groups(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 120),
  details text not null default '' check (char_length(details) <= 2000),
  starts_at timestamptz not null,
  location text not null default '' check (char_length(location) <= 200),
  online_url text not null default '' check (online_url = '' or online_url ~ '^https://'),
  cancelled boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index org_events_org_idx on public.org_events (org_id, starts_at);

create table public.org_rsvps (
  event_id uuid not null references public.org_events(id) on delete cascade,
  member_id uuid not null references public.org_members(id) on delete cascade,
  status text not null check (status in ('going', 'maybe', 'no')),
  updated_at timestamptz not null default now(),
  primary key (event_id, member_id)
);

create table public.org_dms (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.org_members(id) on delete cascade,
  from_staff boolean not null,
  sender_id uuid references auth.users(id) on delete set null,
  sender_label text not null default '' check (char_length(sender_label) <= 80),
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index org_dms_member_idx on public.org_dms (member_id, created_at);

alter table public.org_groups enable row level security;
alter table public.org_group_members enable row level security;
alter table public.org_posts enable row level security;
alter table public.org_events enable row level security;
alter table public.org_rsvps enable row level security;
alter table public.org_dms enable row level security;
revoke all on public.org_groups, public.org_group_members, public.org_posts, public.org_events, public.org_rsvps, public.org_dms from authenticated, anon;

-- ---------------------------------------------------------------- members

create or replace function public.my_member() returns public.org_members
language sql stable security definer set search_path = '' as $$
  select * from public.org_members where user_id = (select auth.uid()) and left_at is null limit 1
$$;
revoke execute on function public.my_member() from public, anon, authenticated;

-- Everything the alum's community page shows.
create or replace function public.alumni_home() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.org_members;
begin
  m := public.my_member();
  if m.id is null then return null; end if;
  return jsonb_build_object(
    'identified', m.identified,
    'groups', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'area', g.area,
        'joined', exists (select 1 from public.org_group_members x where x.group_id = g.id and x.member_id = m.id)) order by g.name)
      from public.org_groups g where g.org_id = m.org_id and g.active), '[]'::jsonb),
    'posts', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'body', p.body, 'author', p.author_label, 'created_at', p.created_at,
        'audience', case when p.group_id is not null then (select name from public.org_groups where id = p.group_id) when p.program_id is not null then (select name from public.org_programs where id = p.program_id) else 'All alumni' end)
        order by p.created_at desc)
      from (select * from public.org_posts p where p.org_id = m.org_id
              and (p.program_id is null or p.program_id = m.program_id)
              and (p.group_id is null or exists (select 1 from public.org_group_members x where x.group_id = p.group_id and x.member_id = m.id))
            order by p.created_at desc limit 50) p), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'details', e.details, 'starts_at', e.starts_at,
        'location', e.location, 'online_url', e.online_url, 'cancelled', e.cancelled,
        'audience', case when e.group_id is not null then (select name from public.org_groups where id = e.group_id) when e.program_id is not null then (select name from public.org_programs where id = e.program_id) else 'All alumni' end,
        'my_rsvp', (select r.status from public.org_rsvps r where r.event_id = e.id and r.member_id = m.id),
        'going', (select count(*) from public.org_rsvps r where r.event_id = e.id and r.status = 'going'))
        order by e.starts_at)
      from public.org_events e where e.org_id = m.org_id and e.starts_at > now() - interval '6 hours'
        and (e.program_id is null or e.program_id = m.program_id)
        and (e.group_id is null or exists (select 1 from public.org_group_members x where x.group_id = e.group_id and x.member_id = m.id))), '[]'::jsonb),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'from_staff', d.from_staff, 'sender', d.sender_label, 'body', d.body, 'created_at', d.created_at, 'read', d.read_at is not null) order by d.created_at)
      from public.org_dms d where d.member_id = m.id), '[]'::jsonb),
    'unread', (select count(*) from public.org_dms d where d.member_id = m.id and d.from_staff and d.read_at is null)
  );
end $$;

create or replace function public.alumni_join_group(p_group uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.org_members;
begin
  m := public.my_member();
  if m.id is null then raise exception 'not enrolled' using errcode = '42501'; end if;
  if not exists (select 1 from public.org_groups where id = p_group and org_id = m.org_id and active) then raise exception 'group not found' using errcode = 'P0002'; end if;
  if p_on then insert into public.org_group_members (group_id, member_id) values (p_group, m.id) on conflict do nothing;
  else delete from public.org_group_members where group_id = p_group and member_id = m.id; end if;
end $$;

create or replace function public.alumni_rsvp(p_event uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.org_members;
begin
  m := public.my_member();
  if m.id is null then raise exception 'not enrolled' using errcode = '42501'; end if;
  if not exists (select 1 from public.org_events e where e.id = p_event and e.org_id = m.org_id and not e.cancelled
                   and (e.program_id is null or e.program_id = m.program_id)
                   and (e.group_id is null or exists (select 1 from public.org_group_members x where x.group_id = e.group_id and x.member_id = m.id))) then
    raise exception 'event not found' using errcode = 'P0002';
  end if;
  if p_status is null then delete from public.org_rsvps where event_id = p_event and member_id = m.id; return; end if;
  if p_status not in ('going', 'maybe', 'no') then raise exception 'bad status' using errcode = '22023'; end if;
  insert into public.org_rsvps (event_id, member_id, status) values (p_event, m.id, p_status)
  on conflict (event_id, member_id) do update set status = excluded.status, updated_at = now();
end $$;

-- A message to the program's coordinators. Only for alumni who share their name.
create or replace function public.alumni_message(p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.org_members; b text := btrim(coalesce(p_body, ''));
begin
  m := public.my_member();
  if m.id is null then raise exception 'not enrolled' using errcode = '42501'; end if;
  if not m.identified then raise exception 'share your name first' using errcode = '42501'; end if;
  if char_length(b) < 1 or char_length(b) > 2000 then raise exception 'message length' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('alumni_message:' || m.id::text));
  if (select count(*) from public.org_dms where member_id = m.id and not from_staff and created_at > now() - interval '1 day') >= 30 then
    raise exception 'daily limit reached' using errcode = 'P0001';
  end if;
  insert into public.org_dms (member_id, from_staff, sender_id, sender_label, body) values (m.id, false, (select auth.uid()), '', b);
end $$;

create or replace function public.alumni_read() returns void
language sql security definer set search_path = '' as $$
  update public.org_dms set read_at = now()
   where member_id = (select id from public.org_members where user_id = (select auth.uid()) and left_at is null) and from_staff and read_at is null
$$;

-- ---------------------------------------------------------------- staff

-- The coordinators' view: groups, events, updates and conversations, with names only for alumni who share them.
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
    'threads', coalesce((select jsonb_agg(t order by t->>'last_at' desc nulls last) from (
        select jsonb_build_object('member_id', m.id, 'first_name', coalesce(nullif(btrim(pr.first_name), ''), 'Alum'),
          'last_at', (select max(d.created_at) from public.org_dms d where d.member_id = m.id),
          'last', (select d.body from public.org_dms d where d.member_id = m.id order by d.created_at desc limit 1),
          'waiting', (select count(*) from public.org_dms d where d.member_id = m.id and not d.from_staff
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
  return coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'from_staff', d.from_staff, 'sender', d.sender_label, 'body', d.body, 'created_at', d.created_at, 'read', d.read_at is not null) order by d.created_at)
    from public.org_dms d where d.member_id = p_member), '[]'::jsonb);
end $$;

create or replace function public.org_reply(p_org uuid, p_member uuid, p_sender text, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare b text := btrim(coalesce(p_body, '')); s text := btrim(coalesce(p_sender, ''));
begin
  if not public.is_org_manager(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.org_members where id = p_member and org_id = p_org and left_at is null and identified) then
    raise exception 'member not available' using errcode = 'P0002';
  end if;
  if char_length(b) < 1 or char_length(b) > 2000 or char_length(s) < 2 or char_length(s) > 80 then raise exception 'message length' using errcode = '22023'; end if;
  insert into public.org_dms (member_id, from_staff, sender_id, sender_label, body) values (p_member, true, (select auth.uid()), s, b);
end $$;

create or replace function public.org_group_save(p_org uuid, p_id uuid, p_name text, p_area text, p_active boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare gid uuid := p_id;
begin
  if not public.is_org_manager(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  if gid is null then
    insert into public.org_groups (org_id, name, area) values (p_org, btrim(p_name), btrim(coalesce(p_area, ''))) returning id into gid;
  else
    update public.org_groups set name = btrim(p_name), area = btrim(coalesce(p_area, '')), active = coalesce(p_active, true) where id = gid and org_id = p_org;
    if not found then raise exception 'group not found' using errcode = 'P0002'; end if;
  end if;
  return gid;
end $$;

create or replace function public.org_post_add(p_org uuid, p_program uuid, p_group uuid, p_author text, p_title text, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  if not public.is_org_manager(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_program is not null and not exists (select 1 from public.org_programs where id = p_program and org_id = p_org) then raise exception 'program not found' using errcode = 'P0002'; end if;
  if p_group is not null and not exists (select 1 from public.org_groups where id = p_group and org_id = p_org) then raise exception 'group not found' using errcode = 'P0002'; end if;
  if (select count(*) from public.org_posts where org_id = p_org and created_at > now() - interval '1 day') >= 30 then raise exception 'daily limit reached' using errcode = 'P0001'; end if;
  insert into public.org_posts (org_id, program_id, group_id, author_id, author_label, title, body)
  values (p_org, p_program, p_group, (select auth.uid()), btrim(p_author), btrim(p_title), btrim(coalesce(p_body, ''))) returning id into pid;
  return pid;
end $$;

create or replace function public.org_post_delete(p_org uuid, p_post uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_org_manager(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  delete from public.org_posts where id = p_post and org_id = p_org;
end $$;

create or replace function public.org_event_save(p_org uuid, p_id uuid, p_program uuid, p_group uuid, p_title text, p_details text,
  p_starts timestamptz, p_location text, p_online text, p_cancelled boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare eid uuid := p_id;
begin
  if not public.is_org_manager(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_program is not null and not exists (select 1 from public.org_programs where id = p_program and org_id = p_org) then raise exception 'program not found' using errcode = 'P0002'; end if;
  if p_group is not null and not exists (select 1 from public.org_groups where id = p_group and org_id = p_org) then raise exception 'group not found' using errcode = 'P0002'; end if;
  if eid is null then
    insert into public.org_events (org_id, program_id, group_id, title, details, starts_at, location, online_url, created_by)
    values (p_org, p_program, p_group, btrim(p_title), btrim(coalesce(p_details, '')), p_starts, btrim(coalesce(p_location, '')), btrim(coalesce(p_online, '')), (select auth.uid()))
    returning id into eid;
  else
    update public.org_events set program_id = p_program, group_id = p_group, title = btrim(p_title), details = btrim(coalesce(p_details, '')),
      starts_at = p_starts, location = btrim(coalesce(p_location, '')), online_url = btrim(coalesce(p_online, '')), cancelled = coalesce(p_cancelled, false)
     where id = eid and org_id = p_org;
    if not found then raise exception 'event not found' using errcode = 'P0002'; end if;
  end if;
  return eid;
end $$;

-- Leaving the program also leaves its groups and RSVPs (the alum keeps their copy of messages).
create or replace function public.leave_org() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); oid uuid; mid uuid;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select org_id, id into oid, mid from public.org_members where user_id = uid and left_at is null;
  delete from public.member_days where member_id = mid;
  delete from public.org_group_members where member_id = mid;
  delete from public.org_rsvps where member_id = mid;
  update public.org_members set left_at = now(), identified = false where id = mid;
  if oid is not null then
    update public.postcards set status = 'hidden' where owner_id = uid and source = 'program' and org_id = oid and delivered_at is null;
  end if;
end $$;

revoke execute on function public.alumni_home(), public.alumni_join_group(uuid, boolean), public.alumni_rsvp(uuid, text), public.alumni_message(text), public.alumni_read(),
  public.org_hub(uuid), public.org_thread(uuid, uuid), public.org_reply(uuid, uuid, text, text), public.org_group_save(uuid, uuid, text, text, boolean),
  public.org_post_add(uuid, uuid, uuid, text, text, text), public.org_post_delete(uuid, uuid),
  public.org_event_save(uuid, uuid, uuid, uuid, text, text, timestamptz, text, text, boolean) from public, anon;
grant execute on function public.alumni_home(), public.alumni_join_group(uuid, boolean), public.alumni_rsvp(uuid, text), public.alumni_message(text), public.alumni_read(),
  public.org_hub(uuid), public.org_thread(uuid, uuid), public.org_reply(uuid, uuid, text, text), public.org_group_save(uuid, uuid, text, text, boolean),
  public.org_post_add(uuid, uuid, uuid, text, text, text), public.org_post_delete(uuid, uuid),
  public.org_event_save(uuid, uuid, uuid, uuid, text, text, timestamptz, text, text, boolean) to authenticated;
