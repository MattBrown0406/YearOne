-- App state: the person's plan, wall, rewards progress and settings, kept on the phone and mirrored here
-- so it survives a lost phone. Only the owner can read or write it.
create table public.user_state (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  state jsonb not null default '{}'::jsonb,
  version int not null default 1,
  updated_at timestamptz not null default now(),
  constraint user_state_size check (pg_column_size(state) < 1000000)
);
alter table public.user_state enable row level security;
create policy "user state: read own" on public.user_state for select to authenticated using (owner_id = (select auth.uid()));
create policy "user state: add own" on public.user_state for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "user state: edit own" on public.user_state for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger user_state_touch before update on public.user_state for each row execute function public.touch_updated_at();

-- Pass it on: one line to someone in their first week. Held as pending until a person reviews it,
-- so nothing reaches a newcomer unread. Signed with first name, region and days sober, or Anonymous.
create table public.community_notes (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 240),
  signer text not null default 'Anonymous' check (char_length(signer) between 1 and 40),
  region text not null default '' check (char_length(region) <= 40),
  days_sober int not null check (days_sober between 0 and 100000),
  status text not null default 'pending' check (status in ('pending','approved','hidden')),
  created_at timestamptz not null default now()
);
create index community_notes_approved_idx on public.community_notes (created_at desc) where status = 'approved';
create index community_notes_author_idx on public.community_notes (author_id);
alter table public.community_notes enable row level security;
-- Members read approved notes from others, and all of their own.
create policy "community notes: read approved or own" on public.community_notes for select to authenticated
  using (status = 'approved' or author_id = (select auth.uid()));
create policy "community notes: write own" on public.community_notes for insert to authenticated
  with check (author_id = (select auth.uid()) and status = 'pending');
-- Authors can't change status or edit after sending; only reviewers (service role) can.
revoke update on public.community_notes from authenticated, anon;

-- At most 5 Pass it on notes per person per day.
create or replace function public.community_notes_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.community_notes where author_id = new.author_id and created_at > now() - interval '1 day') >= 5 then
    raise exception 'daily limit reached' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.community_notes_limit() from public, anon, authenticated;
create trigger community_notes_limit before insert on public.community_notes for each row execute function public.community_notes_limit();
