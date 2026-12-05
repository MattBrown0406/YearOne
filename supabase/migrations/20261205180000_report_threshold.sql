-- One report hides a Pass it on note for everyone and sends it to the admins to decide.
-- The number of reports that hides a note is a setting admins can change in the portal (Settings tab).
create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
insert into public.app_settings (key, value) values ('report_hide_threshold', '1'::jsonb) on conflict (key) do nothing;

create or replace function public.community_note_reports_hide() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t int;
begin
  select greatest(1, least(20, coalesce((value #>> '{}')::int, 1))) into t from public.app_settings where key = 'report_hide_threshold';
  if (select count(distinct reporter_id) from public.community_note_reports where note_id = new.note_id and status = 'open') >= coalesce(t, 1) then
    update public.community_notes set status = 'hidden', review_note = 'Hidden after reports'
     where id = new.note_id and status <> 'hidden';
  end if;
  return new;
end $$;

-- The review queue includes notes hidden by reports.
create or replace function public.moderation_queue()
returns table (id uuid, body text, signer text, region text, days_sober int, status text, screen_flags text[], reports bigint, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_moderator() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    select n.id, n.body, n.signer, n.region, n.days_sober, n.status, n.screen_flags,
           (select count(*) from public.community_note_reports r where r.note_id = n.id), n.created_at
      from public.community_notes n
     where n.status = 'pending' or (n.status = 'hidden' and n.review_note like 'Hidden after%reports')
     order by cardinality(n.screen_flags) desc, n.created_at
     limit 200;
end $$;

-- Strikes: a violation of the Community Standards. The first brings a 24-hour suspension; the member sees the
-- message that broke the standards when they return. A second violation results in deletion (an admin decides).
create table if not exists public.member_strikes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  note_id uuid,
  note_body text not null default '' check (char_length(note_body) <= 1000),
  reason text not null default '' check (char_length(reason) <= 300),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  acknowledged_at timestamptz
);
create index if not exists member_strikes_user_idx on public.member_strikes (user_id);
alter table public.member_strikes enable row level security;
drop policy if exists "strikes: read own" on public.member_strikes;
create policy "strikes: read own" on public.member_strikes for select to authenticated using (user_id = (select auth.uid()));
revoke select, insert, update, delete on public.member_strikes from authenticated, anon;
grant select (id, note_body, created_at, acknowledged_at) on public.member_strikes to authenticated;

create or replace function public.acknowledge_strike(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.member_strikes set acknowledged_at = now() where id = p_id and user_id = (select auth.uid()) and acknowledged_at is null;
$$;
revoke execute on function public.acknowledge_strike(uuid) from public, anon;
grant execute on function public.acknowledge_strike(uuid) to authenticated;
