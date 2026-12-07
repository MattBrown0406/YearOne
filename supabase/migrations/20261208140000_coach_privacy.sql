-- Sponsor and coach view, tightened:
--  - The person sees who accepted each invite (the coach's email), so a forwarded link can't connect the wrong
--    person unnoticed.
--  - The server keeps only the fields some connected coach is allowed to see, not every shareable number.
create or replace function public.my_coaches() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'label', l.label, 'accepted', l.coach_id is not null,
      'coach_email', (select u.email from auth.users u where u.id = l.coach_id),
      'fields', public.coach_effective(l), 'pending_fields', case when l.pending_at > now() then l.pending_fields end,
      'pending_at', case when l.pending_at > now() then l.pending_at end, 'ends_at', l.ends_at, 'created_at', l.created_at) order by l.created_at), '[]'::jsonb)
  from public.coach_links l where l.owner_id = (select auth.uid()) and (l.ends_at is null or l.ends_at > now())
$$;

create or replace function public.save_share_days(p_rows jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); n int := 0; r jsonb; allowed text[];
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  -- Every field any connected coach may see now (including fields still showing while a reduction waits).
  select coalesce(array_agg(distinct f), '{}') into allowed
    from public.coach_links l cross join lateral unnest(public.coach_effective(l)) f
   where l.owner_id = uid and l.coach_id is not null and (l.ends_at is null or l.ends_at > now());
  if coalesce(array_length(allowed, 1), 0) = 0 then
    delete from public.share_days where owner_id = uid; return 0;
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 40 then raise exception 'bad rows' using errcode = '22023'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if (r->>'day') is null or (r->>'day')::date < current_date - 40 or (r->>'day')::date > current_date + 1 then continue; end if;
    insert into public.share_days (owner_id, day, row)
    values (uid, (r->>'day')::date, (select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from jsonb_each(r) e(k, v) where k = any(allowed)))
    on conflict (owner_id, day) do update set row = excluded.row, updated_at = now();
    n := n + 1;
  end loop;
  delete from public.share_days where owner_id = uid and day < current_date - 40;
  return n;
end $$;
