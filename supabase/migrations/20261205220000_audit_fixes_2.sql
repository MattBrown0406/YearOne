-- Fixes from the second backend audit (2026-12-05): reports, moderation and strikes.

-- 1. Reports can only be made the way the app makes them.
--    Before: any member could insert a report with any status, resolver or date (all columns were insertable),
--    report their own note, report notes that aren't shown to anyone yet, and report without limit. With the
--    threshold at 1, one member could walk community_feed() and hide every note in it.
--    Now: members insert only note_id and reason; the server fills in the rest; reports of your own note or of a
--    note that hasn't been approved are dropped silently; at most 10 reports a day per member; a suspended
--    member (whose access token is still valid for up to an hour after the ban) can't report.
revoke insert, update, delete, select on public.community_note_reports from authenticated, anon;
grant insert (note_id, reason) on public.community_note_reports to authenticated;
-- Moderators read reports only through the admin function. Reading the table directly exposed who reported.
drop policy if exists "note reports: moderators read" on public.community_note_reports;

create or replace function public.community_note_reports_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); a uuid; s text;
begin
  if uid is null then return new; end if;               -- service role / SQL editor: trusted
  if exists (select 1 from auth.users where id = uid and banned_until > now()) then
    raise exception 'account suspended' using errcode = '42501';
  end if;
  select author_id, status into a, s from public.community_notes where id = new.note_id;
  if a is null then raise exception 'note not found' using errcode = 'P0002'; end if;
  if a = uid or s = 'pending' then return null; end if;  -- nothing to report: skip without an error
  perform pg_advisory_xact_lock(hashtext('note_reports:' || uid::text));
  if (select count(*) from public.community_note_reports where reporter_id = uid and created_at > now() - interval '1 day') >= 10 then
    raise exception 'report limit reached' using errcode = 'P0001';
  end if;
  new.reporter_id := uid;
  new.status := 'open';
  new.resolved_by := null;
  new.resolved_at := null;
  new.created_at := now();
  return new;
end $$;
revoke execute on function public.community_note_reports_check() from public, anon, authenticated;
drop trigger if exists community_note_reports_check on public.community_note_reports;
create trigger community_note_reports_check before insert on public.community_note_reports
  for each row execute function public.community_note_reports_check();

-- The hide trigger: a malformed threshold setting no longer makes every report fail, and only notes that are
-- live (approved) are hidden by reports.
create or replace function public.community_note_reports_hide() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t int := 1; v jsonb;
begin
  select value into v from public.app_settings where key = 'report_hide_threshold';
  if v is not null and jsonb_typeof(v) = 'number' then
    t := greatest(1, least(20, round((v #>> '{}')::numeric)::int));
  end if;
  if (select count(distinct reporter_id) from public.community_note_reports where note_id = new.note_id and status = 'open') >= t then
    update public.community_notes set status = 'hidden', review_note = 'Hidden after reports'
     where id = new.note_id and status = 'approved';
  end if;
  return new;
end $$;

-- 2. A suspended member can't send Pass it on notes during the hour their old access token still works.
create or replace function public.community_notes_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.created_at := now();
  if exists (select 1 from auth.users where id = new.author_id and banned_until > now()) then
    raise exception 'account suspended' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('community_notes:' || new.author_id::text));
  if (select count(*) from public.community_notes where author_id = new.author_id and created_at > now() - interval '1 day') >= 5 then
    raise exception 'daily limit reached' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- 3. Moderation goes only through the admin function, which checks roles and writes admin_audit.
--    moderate_community_note() let a moderator approve or hide notes with no audit row (and re-approve a note
--    hidden by reports while its reports stayed open). moderation_queue() and admin_overview() are unused by the
--    app; admin_overview() also counted expired suspensions as current.
revoke execute on function public.moderate_community_note(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.moderation_queue() from public, anon, authenticated;
revoke execute on function public.admin_overview() from public, anon, authenticated;
-- Members have no select privilege on community_notes, so this policy did nothing (and doubled policy checks).
drop policy if exists "community notes: moderators read" on public.community_notes;

-- 4. One strike per reported note: a double-tap or a retry can't record a second violation for the same note.
create unique index if not exists member_strikes_user_note_uniq on public.member_strikes (user_id, note_id) where note_id is not null;

-- 5. Indexes for the per-reporter daily count above, and for account deletion cascades (advisor: unindexed foreign keys).
create index if not exists community_note_reports_reporter_idx on public.community_note_reports (reporter_id, created_at);
create index if not exists community_blocks_author_idx on public.community_blocks (author_id);
