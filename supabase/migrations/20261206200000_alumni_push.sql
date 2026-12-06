-- Push notifications for the alumni community: when a coordinator posts an update, creates an event, or replies to an
-- alum, the partner portal asks the alumni-push function to notify the people it's for. Each item is pushed once.

alter table public.org_posts add column if not exists pushed_at timestamptz;
alter table public.org_events add column if not exists pushed_at timestamptz;
alter table public.org_dms add column if not exists pushed_at timestamptz;

-- org_reply now returns the new message's id, so the portal can ask for it to be pushed.
drop function if exists public.org_reply(uuid, uuid, text, text);
create function public.org_reply(p_org uuid, p_member uuid, p_sender text, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare b text := btrim(coalesce(p_body, '')); s text := btrim(coalesce(p_sender, '')); mid uuid;
begin
  if not public.is_org_manager(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.org_members where id = p_member and org_id = p_org and left_at is null and identified) then
    raise exception 'member not available' using errcode = 'P0002';
  end if;
  if char_length(b) < 1 or char_length(b) > 2000 or char_length(s) < 2 or char_length(s) > 80 then raise exception 'message length' using errcode = '22023'; end if;
  insert into public.org_dms (member_id, from_staff, sender_id, sender_label, body) values (p_member, true, (select auth.uid()), s, b) returning id into mid;
  return mid;
end $$;
revoke execute on function public.org_reply(uuid, uuid, text, text) from public, anon;
grant execute on function public.org_reply(uuid, uuid, text, text) to authenticated;

-- New installs get the alumni switch on by default (existing rows without it are treated as on).
alter table public.notification_prefs alter column kinds set default
  '{"morning":true,"evening":true,"meds":true,"meetings":true,"milestones":true,"storms":true,"arrivals":true,"quiet":true,"review":true,"alumni":true}'::jsonb;
