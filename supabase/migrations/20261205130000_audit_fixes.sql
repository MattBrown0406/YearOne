-- Fixes from the 2026-12-05 audit (see docs/bug-audit-2026-12-05.md).

-- 1. Pass it on screening: flags are appended with array_append (text || text[] was ambiguous).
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

-- 2. Pass it on privacy. Members never see who wrote a note or when (only the signature they chose),
--    and only approved notes from others, through community_feed(). Writers can set only the note itself.
revoke select, insert, update, delete on public.community_notes from authenticated, anon;
grant insert (body, signer, region, days_sober) on public.community_notes to authenticated;

create or replace function public.community_feed(p_limit int default 200)
returns table (id uuid, body text, signer text, region text, days_sober int)
language sql stable security definer set search_path = '' as $$
  select n.id, n.body, n.signer, n.region, n.days_sober
    from public.community_notes n
   where n.status = 'approved' and n.author_id <> (select auth.uid())
   order by n.created_at desc
   limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;
revoke execute on function public.community_feed(int) from public, anon;
grant execute on function public.community_feed(int) to authenticated;

create or replace function public.moderation_queue()
returns table (id uuid, body text, signer text, region text, days_sober int, status text, screen_flags text[], reports bigint, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_moderator() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    select n.id, n.body, n.signer, n.region, n.days_sober, n.status, n.screen_flags,
           (select count(*) from public.community_note_reports r where r.note_id = n.id), n.created_at
      from public.community_notes n
     where n.status = 'pending'
        or (n.status = 'hidden' and n.review_note = 'Hidden after 3 reports')
     order by cardinality(n.screen_flags) desc, n.created_at
     limit 200;
end $$;
revoke execute on function public.moderation_queue() from public, anon;
grant execute on function public.moderation_queue() to authenticated;

-- The daily limit can't be dodged by choosing created_at, and two notes sent at once are counted in order.
create or replace function public.community_notes_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.created_at := now();
  perform pg_advisory_xact_lock(hashtext('community_notes:' || new.author_id::text));
  if (select count(*) from public.community_notes where author_id = new.author_id and created_at > now() - interval '1 day') >= 5 then
    raise exception 'daily limit reached' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- 3. App state is saved only on top of the version the phone last saw, so an old or empty copy can't
--    overwrite newer progress from another phone. On a conflict the app merges and tries again.
create or replace function public.save_user_state(p_state jsonb, p_base int)
returns int language plpgsql security definer set search_path = '' as $$
declare v int; uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_state is null or jsonb_typeof(p_state) <> 'object' then raise exception 'bad state' using errcode = '22023'; end if;
  insert into public.user_state as u (owner_id, state, version, updated_at)
  values (uid, p_state, 1, now())
  on conflict (owner_id) do update
     set state = excluded.state, version = u.version + 1, updated_at = now()
   where u.version = p_base
  returning u.version into v;
  if v is null then raise exception 'version conflict' using errcode = '40001'; end if;
  return v;
end $$;
revoke execute on function public.save_user_state(jsonb, int) from public, anon;
grant execute on function public.save_user_state(jsonb, int) to authenticated;
revoke insert, update on public.user_state from authenticated, anon;

-- 4. Push tokens: a device can be claimed by whoever is signed in on it now.
create or replace function public.claim_push_token(p_token text, p_platform text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if char_length(coalesce(p_token, '')) not between 10 and 200 or p_platform not in ('ios', 'android', 'web') then
    raise exception 'bad token' using errcode = '22023';
  end if;
  insert into public.push_tokens as t (owner_id, token, platform, last_seen_at)
  values ((select auth.uid()), p_token, p_platform, now())
  on conflict (token) do update set owner_id = (select auth.uid()), platform = excluded.platform, last_seen_at = now();
end $$;
revoke execute on function public.claim_push_token(text, text) from public, anon;
grant execute on function public.claim_push_token(text, text) to authenticated;

-- 5. Postcards: the owner can only mark one delivered. Hidden stays hidden.
revoke update on public.postcards from authenticated, anon;
grant update (delivered_at) on public.postcards to authenticated;

-- 6. Postcards from one contributor: at most 10 a day, counted in order even when sent at the same moment.
create or replace function public.postcards_daily_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.contributor_id is null then return new; end if;
  perform pg_advisory_xact_lock(hashtext('postcards:' || new.contributor_id::text));
  if (select count(*) from public.postcards where contributor_id = new.contributor_id and created_at > now() - interval '1 day') >= 10 then
    raise exception 'daily limit reached' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.postcards_daily_limit() from public, anon, authenticated;
drop trigger if exists postcards_daily_limit on public.postcards;
create trigger postcards_daily_limit before insert on public.postcards for each row execute function public.postcards_daily_limit();
