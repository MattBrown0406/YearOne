-- Block a Pass it on writer (App Store guideline 1.2): the person never sees notes from that writer again.
-- The writer stays anonymous: blocks are made from a note, and nobody can read who wrote it.
create table if not exists public.community_blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, author_id)
);
alter table public.community_blocks enable row level security;
-- No client policies: only the functions below touch it.

create or replace function public.block_note_writer(p_note uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare a uuid;
begin
  if (select auth.uid()) is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select author_id into a from public.community_notes where id = p_note;
  if a is null then raise exception 'note not found' using errcode = 'P0002'; end if;
  if a = (select auth.uid()) then return; end if;
  insert into public.community_blocks (blocker_id, author_id) values ((select auth.uid()), a) on conflict do nothing;
end $$;
revoke execute on function public.block_note_writer(uuid) from public, anon;
grant execute on function public.block_note_writer(uuid) to authenticated;

create or replace function public.community_feed(p_limit int default 200)
returns table (id uuid, body text, signer text, region text, days_sober int)
language sql stable security definer set search_path = '' as $$
  select n.id, n.body, n.signer, n.region, n.days_sober
    from public.community_notes n
   where n.status = 'approved' and n.author_id <> (select auth.uid())
     and not exists (select 1 from public.community_blocks b where b.blocker_id = (select auth.uid()) and b.author_id = n.author_id)
   order by n.created_at desc
   limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;
