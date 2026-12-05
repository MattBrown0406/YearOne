-- Admin portal: roles, member status, report handling and an audit log.
-- Every privileged action runs in the `admin` edge function, which checks the caller's role first.

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.admins enable row level security;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- Admins can do everything moderators can.
create or replace function public.is_moderator() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.moderators where user_id = (select auth.uid()))
      or exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;

-- Why an account was suspended (the suspension itself is a ban on the sign-in account).
create table if not exists public.member_status (
  user_id uuid primary key references auth.users(id) on delete cascade,
  suspended boolean not null default false,
  reason text not null default '' check (char_length(reason) <= 300),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.member_status enable row level security;

-- Reports get a resolution.
alter table public.community_note_reports
  add column if not exists status text not null default 'open' check (status in ('open', 'dismissed', 'actioned')),
  add column if not exists resolved_by uuid references auth.users(id) on delete set null,
  add column if not exists resolved_at timestamptz;
create index if not exists community_note_reports_open_idx on public.community_note_reports (created_at) where status = 'open';

-- Every admin action, kept for accountability. Read only through the admin function.
create table if not exists public.admin_audit (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null,
  actor_email text not null default '',
  action text not null,
  target_user uuid,
  target_email text not null default '',
  target_note uuid,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.admin_audit enable row level security;
create index if not exists admin_audit_created_idx on public.admin_audit (created_at desc);

-- Aggregate numbers for the overview, without exposing anyone's recovery data.
create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_moderator() then raise exception 'not allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'members', (select count(*) from auth.users),
    'new_7d', (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'active_7d', (select count(*) from auth.users where last_sign_in_at > now() - interval '7 days'),
    'checked_in_today', (select count(distinct owner_id) from public.checkins where day = (now() at time zone 'America/Los_Angeles')::date),
    'suspended', (select count(*) from public.member_status where suspended),
    'notes_pending', (select count(*) from public.community_notes where status = 'pending'),
    'notes_flagged', (select count(*) from public.community_notes where status = 'pending' and cardinality(screen_flags) > 0),
    'notes_approved', (select count(*) from public.community_notes where status = 'approved'),
    'reports_open', (select count(distinct note_id) from public.community_note_reports where status = 'open'),
    'contributors', (select count(*) from public.contributors),
    'messages_from_people', (select count(*) from public.postcards)
  );
end $$;
revoke execute on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;
