-- Pass it on screening. Three layers, so nothing harmful or unhelpful reaches someone in their first week:
--   1. Automatic checks when a note is sent. Links, email addresses, phone numbers and usernames are refused
--      outright (newcomers must never be contacted outside the app). Other risks are flagged for the reviewer.
--   2. Human review. Every note stays 'pending' until a moderator approves it. Authors can't approve their own.
--   3. Reports. Anyone who receives a note can report it; three reports from different people hide it at once.
-- Reviewer guidance: docs/moderation.md.

alter table public.community_notes
  add column if not exists screen_flags text[] not null default '{}',
  add column if not exists reviewed_by uuid references auth.users(id) on delete set null,
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_note text not null default '' check (char_length(review_note) <= 200);

-- Moderators are added by the team with the service role. There are no client policies on this table.
create table if not exists public.moderators (
  user_id uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.moderators enable row level security;

create or replace function public.is_moderator() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.moderators where user_id = (select auth.uid()));
$$;
revoke execute on function public.is_moderator() from public, anon;
grant execute on function public.is_moderator() to authenticated;

create or replace function public.community_notes_screen() returns trigger
language plpgsql set search_path = '' as $$
declare
  b text := lower(new.body);
  f text[] := '{}';
begin
  -- Refused: ways to contact the writer or anyone else outside the app.
  if b ~ '(https?://|www\.|[a-z0-9-]+\.(com|net|org|io|co|me|ly|gg|app|xyz|info|biz)(\M|/))' then
    raise exception 'Notes can''t include links.' using errcode = 'P0001';
  end if;
  if b ~ '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}' then
    raise exception 'Notes can''t include email addresses.' using errcode = 'P0001';
  end if;
  if b ~ '[0-9]{7,}' or b ~ '[0-9]{3}[ .)-]{1,2}[0-9]{3}[ .-][0-9]{4}' then
    raise exception 'Notes can''t include phone numbers.' using errcode = 'P0001';
  end if;
  if b ~ '(^|[^a-z0-9])@[a-z0-9_.]{3,}' or b ~ '\m(snapchat|snap me|insta|instagram|telegram|whatsapp|signal me|kik|discord|venmo|cash ?app|zelle|paypal|dm me|text me|hit me up)\M' then
    raise exception 'Notes can''t include usernames or ways to contact you.' using errcode = 'P0001';
  end if;

  -- Flagged for the reviewer (a person decides).
  if b ~ '\m(call me|add me|find me|reach me|message me)\M' then
    f := array_append(f, 'asks for contact');
  end if;
  if b ~ '(relapse is (a |just )?(normal |natural )?part|part of (the|my|your) (journey|recovery|process)|everyone relapses|just one|one (drink|hit|time) won|won''t hurt|moderat|controlled (drinking|use)|reward yourself with|you deserve a (drink|hit))' then
    f := array_append(f, 'use-permissive or relapse framing');
  end if;
  if b ~ '\m(kill (yourself|urself)|kys|end it|suicide|suicidal|overdos|od''?d)' then
    f := array_append(f, 'self-harm or crisis');
  end if;
  if b ~ '\m(plug|dealer|for sale|selling|fent|fentanyl|meth|heroin|coke|cocaine|crack|percs?|oxy|xanax|xans|bars|molly|shrooms|pills)\M' then
    f := array_append(f, 'substances named');
  end if;
  if b ~ '\m(fuck|shit|bitch|cunt|retard|fag|n[i1]gg|whore|slut|loser|pathetic|worthless|weak)' then
    f := array_append(f, 'language or put-downs');
  end if;
  if b ~ '\m(lol|lmao|jk|haha)\M' or b ~ '(.)\1{5,}' then
    f := array_append(f, 'possible joke or spam');
  end if;
  if char_length(btrim(new.body)) < 15 then
    f := array_append(f, 'very short');
  end if;
  if new.body ~ '[A-Z]{12,}' then
    f := array_append(f, 'shouting');
  end if;

  new.screen_flags := f;
  new.status := 'pending';
  new.reviewed_by := null;
  new.reviewed_at := null;
  new.review_note := '';
  return new;
end $$;
revoke execute on function public.community_notes_screen() from public, anon, authenticated;
drop trigger if exists community_notes_screen on public.community_notes;
create trigger community_notes_screen before insert on public.community_notes
  for each row execute function public.community_notes_screen();

-- Moderators can read the queue.
drop policy if exists "community notes: moderators read" on public.community_notes;
create policy "community notes: moderators read" on public.community_notes for select to authenticated
  using ((select public.is_moderator()));

-- The only way a note's status changes. A moderator can't review their own note.
create or replace function public.moderate_community_note(p_id uuid, p_status text, p_note text default '')
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_moderator() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_status not in ('approved', 'hidden') then
    raise exception 'status must be approved or hidden' using errcode = '22023';
  end if;
  update public.community_notes
     set status = p_status, reviewed_by = (select auth.uid()), reviewed_at = now(), review_note = left(coalesce(p_note, ''), 200)
   where id = p_id and author_id <> (select auth.uid());
  if not found then
    raise exception 'note not found' using errcode = 'P0002';
  end if;
end $$;
revoke execute on function public.moderate_community_note(uuid, text, text) from public, anon;
grant execute on function public.moderate_community_note(uuid, text, text) to authenticated;

-- Reports from people who received a note.
create table if not exists public.community_note_reports (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.community_notes(id) on delete cascade,
  reporter_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  reason text not null check (reason in ('not-helpful', 'harmful', 'contact', 'other')),
  created_at timestamptz not null default now(),
  unique (note_id, reporter_id)
);
create index if not exists community_note_reports_note_idx on public.community_note_reports (note_id);
alter table public.community_note_reports enable row level security;
drop policy if exists "note reports: add own" on public.community_note_reports;
create policy "note reports: add own" on public.community_note_reports for insert to authenticated
  with check (reporter_id = (select auth.uid()));
drop policy if exists "note reports: moderators read" on public.community_note_reports;
create policy "note reports: moderators read" on public.community_note_reports for select to authenticated
  using ((select public.is_moderator()));

-- Three reports from different people hide a note until a moderator looks again.
create or replace function public.community_note_reports_hide() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(distinct reporter_id) from public.community_note_reports where note_id = new.note_id) >= 3 then
    update public.community_notes set status = 'hidden', review_note = 'Hidden after 3 reports' where id = new.note_id and status = 'approved';
  end if;
  return new;
end $$;
revoke execute on function public.community_note_reports_hide() from public, anon, authenticated;
drop trigger if exists community_note_reports_hide on public.community_note_reports;
create trigger community_note_reports_hide after insert on public.community_note_reports
  for each row execute function public.community_note_reports_hide();
