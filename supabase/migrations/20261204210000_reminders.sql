-- Reminders: each person's settings, their devices' push tokens, daily check-ins (so evening nudges
-- only go out when today isn't done), and a log so the same reminder is never sent twice in a day.

create table public.notification_prefs (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  enabled boolean not null default true,
  discreet boolean not null default true,           -- lock-screen text never mentions recovery or substances
  timezone text not null default 'America/Los_Angeles' check (char_length(timezone) <= 64),
  morning_time time not null default '08:00',
  evening_time time not null default '20:00',
  quiet_start time not null default '22:00',
  quiet_end time not null default '07:00',
  kinds jsonb not null default '{"morning":true,"evening":true,"meds":true,"meetings":true,"milestones":true,"storms":true,"arrivals":true,"quiet":true}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.notification_prefs enable row level security;
create policy "notification prefs: read own" on public.notification_prefs for select to authenticated using (owner_id = (select auth.uid()));
create policy "notification prefs: add own" on public.notification_prefs for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "notification prefs: edit own" on public.notification_prefs for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger notification_prefs_touch before update on public.notification_prefs for each row execute function public.touch_updated_at();

-- New members get default reminder settings alongside their profile.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  insert into public.notification_prefs (owner_id) values (new.id) on conflict (owner_id) do nothing;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create table public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  token text not null unique check (char_length(token) between 10 and 200),
  platform text check (platform in ('ios','android','web')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index push_tokens_owner_idx on public.push_tokens (owner_id);
alter table public.push_tokens enable row level security;
create policy "push tokens: read own" on public.push_tokens for select to authenticated using (owner_id = (select auth.uid()));
create policy "push tokens: add own" on public.push_tokens for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "push tokens: remove own" on public.push_tokens for delete to authenticated using (owner_id = (select auth.uid()));

create table public.checkins (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,
  sober boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (owner_id, day)
);
alter table public.checkins enable row level security;
create policy "checkins: read own" on public.checkins for select to authenticated using (owner_id = (select auth.uid()));
create policy "checkins: add own" on public.checkins for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "checkins: edit own" on public.checkins for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create table public.notification_log (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  local_day date not null,
  sent_at timestamptz not null default now(),
  unique (owner_id, kind, local_day)
);
alter table public.notification_log enable row level security;
create policy "notification log: read own" on public.notification_log for select to authenticated using (owner_id = (select auth.uid()));
