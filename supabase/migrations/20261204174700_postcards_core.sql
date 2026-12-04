-- Profiles, contributors, invite links, postcards (written or audio).
-- The person in recovery owns every row. Contributors never get accounts:
-- they send through a private invite link handled by the send-postcard edge function.

create extension if not exists pgcrypto with schema extensions;

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

-- Profiles -------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  first_name text not null default '' check (char_length(first_name) <= 40),
  sober_date date,
  recovery_path text not null default 'other' check (recovery_path in ('12step','smart','faith','other')),
  takes_medication boolean not null default false,
  matters text[] not null default '{}' check (matters <@ array['kids','family','work','faith','fitness','outdoors','create','pets','learning']::text[]),
  child_name text not null default '' check (char_length(child_name) <= 30),
  pet_name text not null default '' check (char_length(pet_name) <= 30),
  staying_sober_for text not null default '' check (char_length(staying_sober_for) <= 60),
  tone text not null default 'warm' check (tone in ('warm','direct','light')),
  postcards_from_people boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "profiles: read own" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "profiles: insert own" on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy "profiles: update own" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin insert into public.profiles (id) values (new.id) on conflict (id) do nothing; return new; end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Contributors (the person's people) -----------------------------------------
create table public.contributors (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 60),
  relationship text not null default '' check (char_length(relationship) <= 40),
  can_send boolean not null default true,
  created_at timestamptz not null default now()
);
create index contributors_owner_idx on public.contributors (owner_id);
alter table public.contributors enable row level security;
create policy "contributors: read own" on public.contributors for select to authenticated using (owner_id = (select auth.uid()));
create policy "contributors: add own" on public.contributors for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "contributors: edit own" on public.contributors for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "contributors: remove own" on public.contributors for delete to authenticated using (owner_id = (select auth.uid()));

-- Invite links (only a SHA-256 hash of each token is stored) -------------------
create table public.contributor_invites (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  contributor_id uuid not null references public.contributors(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null default now() + interval '60 days',
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index contributor_invites_contributor_idx on public.contributor_invites (contributor_id);
create index contributor_invites_owner_idx on public.contributor_invites (owner_id);
alter table public.contributor_invites enable row level security;
create policy "invites: read own" on public.contributor_invites for select to authenticated using (owner_id = (select auth.uid()));
create policy "invites: revoke own" on public.contributor_invites for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
revoke insert, update, delete on public.contributor_invites from anon, authenticated;
grant update (revoked_at) on public.contributor_invites to authenticated;

-- Creates an invite link token for one of the caller's contributors. Returns the raw token once.
-- SECURITY DEFINER on purpose: callers can't insert invites directly; ownership is checked here.
create or replace function public.create_contributor_invite(p_contributor_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; v_token text;
begin
  select owner_id into v_owner from public.contributors where id = p_contributor_id;
  if v_owner is null or v_owner <> auth.uid() then
    raise exception 'contributor not found' using errcode = '42501';
  end if;
  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.contributor_invites (owner_id, contributor_id, token_hash)
  values (v_owner, p_contributor_id, encode(extensions.digest(v_token, 'sha256'), 'hex'));
  return v_token;
end $$;
revoke execute on function public.create_contributor_invite(uuid) from public, anon;
grant execute on function public.create_contributor_invite(uuid) to authenticated;

-- Postcards -------------------------------------------------------------------
create table public.postcards (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  contributor_id uuid references public.contributors(id) on delete set null,
  source text not null default 'person' check (source in ('person','community')),
  kind text not null check (kind in ('text','audio')),
  body text check (char_length(body) <= 1000),
  audio_path text,
  duration_seconds int check (duration_seconds between 1 and 120),
  tier text not null default 's' check (tier in ('s','m','b')),
  status text not null default 'ready' check (status in ('ready','hidden')),
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  constraint postcards_content check (
    (kind = 'text' and body is not null and char_length(btrim(body)) > 0 and audio_path is null and duration_seconds is null)
    or (kind = 'audio' and audio_path is not null and duration_seconds is not null)
  )
);
create index postcards_owner_undelivered_idx on public.postcards (owner_id, delivered_at) where status = 'ready';
create index postcards_contributor_created_idx on public.postcards (contributor_id, created_at);
alter table public.postcards enable row level security;
create policy "postcards: read own" on public.postcards for select to authenticated using (owner_id = (select auth.uid()));
create policy "postcards: mark own" on public.postcards for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
revoke insert, update, delete on public.postcards from anon, authenticated;
grant update (delivered_at, status) on public.postcards to authenticated;

-- Private audio bucket: objects live at <owner_id>/<postcard_id>.<ext> ---------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('postcard-audio', 'postcard-audio', false, 10485760,
        array['audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav','audio/x-wav','audio/aac','audio/x-m4a'])
on conflict (id) do nothing;

create policy "postcard audio: owner can listen" on storage.objects for select to authenticated
  using (bucket_id = 'postcard-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);
