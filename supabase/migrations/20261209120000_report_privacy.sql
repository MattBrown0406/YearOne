-- Program reports can't be used to single anyone out (bug audit, December 9).
--
-- 1. The enrolled count ('cohort') is withheld under 11, like every other figure.
-- 2. Staff can ask only for the windows the portal offers: discharged in the last 3, 6 or 12 months (counted from the start of that
--    month), or all time. Any other discharge window, and any end date, is refused. Before this, a one-day window, or two windows
--    whose groups differed by one person, could be subtracted to show that person's figures.
-- 3. A view is withheld when a wider one (a longer window, or all programs) holds between 1 and 10 more people, because comparing
--    the two would show those few people's figures.
-- 4. The "enrolled" response figure no longer counts people who left the program, and counts each person once.

create or replace function public.org_report_core(p_org uuid, p_program uuid default null, p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  k constant int := 11;
  res jsonb;
begin
  with cohort as (
    select m.id, (current_date - m.discharged_on) as elapsed, m.consent_version,
           greatest(0, (m.consented_at at time zone 'utc')::date - m.discharged_on) as joined_d,
           (m.consented_at at time zone 'utc')::date - m.discharged_on as joined_raw
      from public.org_members m
     where m.org_id = p_org and m.left_at is null and m.discharged_on <= current_date
       and (p_program is null or m.program_id = p_program)
       and (p_from is null or m.discharged_on >= p_from)
       and (p_to is null or m.discharged_on <= p_to)
  ),
  ms as (select unnest(array[30, 60, 90, 180, 270, 365]) as m),
  per as (
    select ms.m, c.id,
      exists (select 1 from public.member_days x where x.member_id = c.id and x.d between ms.m - 6 and ms.m and x.checked_in) as active,
      exists (select 1 from public.member_days x where x.member_id = c.id and x.d between 0 and ms.m and x.lapse) as returned
    from ms join cohort c on c.elapsed >= ms.m and c.joined_d <= ms.m
  ),
  milestones as (
    select ms.m,
      count(per.id) as eligible,
      count(*) filter (where per.active) as active,
      count(*) filter (where per.active and not per.returned) as sober,
      count(*) filter (where per.returned) as returned,
      count(*) filter (where per.id is not null and not per.active) as lost
    from ms left join per on per.m = ms.m
    group by ms.m
  ),
  firsts as (
    select c.id, min(x.d) as f from cohort c join public.member_days x on x.member_id = c.id and x.lapse and x.d <= 365 group by c.id
  ),
  comeback as (
    select count(*) as n,
      count(*) filter (where exists (select 1 from public.member_days y where y.member_id = f.id and y.d between f.f + 1 and f.f + 7 and y.checked_in and not y.lapse)) as back
    from firsts f
  ),
  days as (
    select x.* from public.member_days x join cohort c on c.id = x.member_id where x.d <= 365
  ),
  eng as (
    select
      count(distinct member_id) as members,
      count(*) as member_days,
      sum(case when checked_in then 1 else 0 end) as checkins,
      sum(case when kept then 1 else 0 end) as kept,
      sum(meetings) as meetings,
      sum(plan_due) as plan_due, sum(plan_done) as plan_done,
      sum(doses_due) as doses_due, sum(doses_taken) as doses_taken,
      count(distinct member_id) filter (where doses_due > 0) as med_members,
      sum(rides) as rides,
      sum(ride_before * rides) filter (where ride_before is not null and ride_after is not null) as rb,
      sum(ride_after * rides) filter (where ride_before is not null and ride_after is not null) as ra,
      sum(rides) filter (where ride_before is not null and ride_after is not null) as rated
    from days
  ),
  sev as (
    select count(*) as n, count(*) filter (where s >= 3) as three
    from (select distinct on (member_id) member_id, seven as s from days order by member_id, d desc) z
  ),
  months as (
    select to_char(date_trunc('month', m.discharged_on), 'YYYY-MM') as month, count(*) as n
      from public.org_members m join cohort c on c.id = m.id group by 1 order by 1
  ),
  -- Aftercare: only members who agreed to share appointments (consent version 2 or later).
  aft as (
    select c.id, c.elapsed, c.joined_d,
      (select min(x.d) from public.member_days x where x.member_id = c.id and x.appts_went > 0) as first_went,
      (select coalesce(sum(x.appts_went), 0) from public.member_days x where x.member_id = c.id and x.d between 0 and 30) as went30,
      (select coalesce(sum(x.appts_due), 0) from public.member_days x where x.member_id = c.id and x.d between 0 and 90) as due90,
      (select coalesce(sum(x.appts_went), 0) from public.member_days x where x.member_id = c.id and x.d between 0 and 90) as went90
    from cohort c where c.consent_version >= 2
  ),
  fu as (
    select
      count(*) filter (where elapsed >= 7 and joined_d <= 0) as n7,
      count(*) filter (where elapsed >= 7 and joined_d <= 0 and first_went between 0 and 7) as y7,
      count(*) filter (where elapsed >= 30 and joined_d <= 7) as n30,
      count(*) filter (where elapsed >= 30 and joined_d <= 7 and first_went between 0 and 30) as y30,
      count(*) filter (where elapsed >= 30 and joined_d <= 7 and went30 >= 2) as e30,
      count(*) filter (where due90 > 0) as att_n,
      coalesce(sum(due90), 0) as due90, coalesce(sum(went90), 0) as went90
    from aft
  ),
  -- Medication continuity: on medication in the first two weeks after discharge, still taking 80%+ of doses in days 151–180.
  medc as (
    select c.id,
      exists (select 1 from public.member_days x where x.member_id = c.id and x.d between 0 and 14 and x.doses_due > 0) as on_meds,
      (select case when sum(x.doses_due) > 0 then sum(x.doses_taken)::numeric / sum(x.doses_due) end from public.member_days x where x.member_id = c.id and x.d between 151 and 180) as late
    from cohort c where c.elapsed >= 180 and c.joined_d <= 14
  ),
  mc as (select count(*) filter (where on_meds) as n, count(*) filter (where on_meds and late >= 0.8) as y from medc),
  -- Recovery capital (BARC-10 totals).
  caps as (select b.member_id, b.d, b.score from public.member_barc b join cohort c on c.id = b.member_id where c.consent_version >= 2),
  base as (select distinct on (member_id) member_id, score from caps where d <= 30 order by member_id, d),
  rcm as (select * from (values (90, 15), (180, 30), (365, 30)) v(m, w)),
  at_m as (
    select rcm.m, z.member_id, z.score from rcm
    cross join lateral (select distinct on (c.member_id) c.member_id, c.score from caps c where c.d between rcm.m - rcm.w and rcm.m + rcm.w order by c.member_id, abs(c.d - rcm.m)) z
  ),
  rc_rows as (
    select rcm.m, count(a.member_id) as n, avg(a.score) as mean, count(*) filter (where a.score >= 47) as hi,
      count(b.member_id) as paired, avg(a.score - b.score) filter (where b.member_id is not null) as chg,
      count(*) filter (where b.member_id is not null and a.score > b.score) as up
    from rcm left join at_m a on a.m = rcm.m left join base b on b.member_id = a.member_id
    group by rcm.m
  ),
  -- Response: discharges staff entered, against enrollments, by month.
  dm as (
    select month, sum(n) as n from public.org_discharges
     where org_id = p_org and (p_program is null or program_id = p_program)
       and (p_from is null or month >= date_trunc('month', p_from)::date) and (p_to is null or month <= p_to)
     group by month
  ),
  em as (
    select date_trunc('month', m.discharged_on)::date as month, count(distinct m.user_id) as n from public.org_members m
     where m.org_id = p_org and m.left_at is null and (p_program is null or m.program_id = p_program) and m.discharged_on <= current_date
     group by 1
  ),
  resp as (select dm.month, dm.n as discharged, coalesce(em.n, 0) as enrolled from dm left join em on em.month = dm.month),
  -- Life outcomes (consent version 3): housing, work or school, ER or hospital, legal trouble, treatment stays.
  lives as (select l.* from public.member_life l join cohort c on c.id = l.member_id where c.consent_version >= 3),
  lbase as (select distinct on (member_id) * from lives where d <= 30 order by member_id, d),
  lat as (
    select 0 as m, b.* from lbase b
    union all
    select rcm.m, z.* from rcm cross join lateral (
      select distinct on (l.member_id) l.* from lives l where l.d between rcm.m - rcm.w and rcm.m + rcm.w order by l.member_id, abs(l.d - rcm.m)) z
  ),
  life_rows as (
    select m.m,
      count(lat.member_id) as n,
      count(*) filter (where lat.housing in ('own', 'sober')) as h_yes, count(*) filter (where lat.housing <> '') as h_n,
      count(*) filter (where lat.work in ('ft', 'pt', 'school')) as w_yes, count(*) filter (where lat.work <> '') as w_n,
      count(*) filter (where lat.er = 'yes') as er_yes, count(*) filter (where lat.er <> '') as er_n,
      count(*) filter (where lat.legal = 'yes') as lg_yes, count(*) filter (where lat.legal <> '') as lg_n,
      count(*) filter (where lat.readmit = 'yes') as rd_yes, count(*) filter (where lat.readmit <> '') as rd_n
    from (values (0), (90), (180), (365)) m(m) left join lat on lat.m = m.m
    group by m.m
  ),
  timing as (
    select count(*) as n,
      count(*) filter (where joined_raw <= 0) as before,
      count(*) filter (where joined_raw between 1 and 30) as d30,
      count(*) filter (where joined_raw between 31 and 90) as d90,
      count(*) filter (where joined_raw > 90) as later
    from cohort
  )
  select jsonb_build_object(
    'min_group', k,
    'cohort', (select case when count(*) >= k then count(*) end from cohort),
    'cohort_suppressed', (select count(*) from cohort) < k,
    'by_month', (select coalesce(jsonb_agg(jsonb_build_object('month', month, 'n', case when n >= k then n end, 'suppressed', n < k)), '[]'::jsonb) from months),
    'milestones', (select jsonb_agg(jsonb_build_object(
        'day', m, 'eligible', case when eligible >= k then eligible end, 'suppressed', eligible < k,
        'active', case when eligible >= k then round(100.0 * active / eligible) end,
        'sober', case when eligible >= k then round(100.0 * sober / eligible) end,
        'returned', case when eligible >= k then round(100.0 * returned / eligible) end,
        'lost', case when eligible >= k then round(100.0 * lost / eligible) end) order by m) from milestones),
    'comeback', (select jsonb_build_object('n', case when n >= k then n end, 'suppressed', n < k,
        'pct', case when n >= k then round(100.0 * back / n) end) from comeback),
    'engagement', (select jsonb_build_object(
        'members', case when members >= k then members end, 'suppressed', members < k,
        'checkins_per_week', case when members >= k and member_days > 0 then round(7.0 * checkins / member_days, 1) end,
        'kept_pct', case when members >= k and member_days > 0 then round(100.0 * kept / member_days) end,
        'meetings_per_week', case when members >= k and member_days > 0 then round(7.0 * meetings / member_days, 1) end,
        'plan_pct', case when members >= k and plan_due > 0 then round(100.0 * plan_done / plan_due) end,
        'med_pct', case when med_members >= k and doses_due > 0 then round(100.0 * doses_taken / doses_due) end,
        'med_suppressed', med_members < k,
        'rides_per_month', case when members >= k and member_days > 0 then round(30.0 * rides / member_days, 1) end,
        'ride_before', case when members >= k and rated > 0 then round(rb / rated, 1) end,
        'ride_after', case when members >= k and rated > 0 then round(ra / rated, 1) end) from eng),
    'seven3_pct', (select case when n >= k then round(100.0 * three / n) end from sev),
    'aftercare', (select jsonb_build_object(
        'n7', case when n7 >= k then n7 end, 'fu7', case when n7 >= k then round(100.0 * y7 / n7) end,
        'n30', case when n30 >= k then n30 end, 'fu30', case when n30 >= k then round(100.0 * y30 / n30) end,
        'engaged30', case when n30 >= k then round(100.0 * e30 / n30) end,
        'att_n', case when att_n >= k then att_n end, 'attend90', case when att_n >= k and due90 > 0 then round(100.0 * went90 / due90) end) from fu),
    'med_continuity', (select jsonb_build_object('n', case when n >= k then n end, 'pct', case when n >= k then round(100.0 * y / n) end) from mc),
    'capital', jsonb_build_object(
      'baseline', (select jsonb_build_object('n', case when count(*) >= k then count(*) end, 'mean', case when count(*) >= k then round(avg(score), 1) end,
          'hi', case when count(*) >= k then round(100.0 * count(*) filter (where score >= 47) / count(*)) end) from base),
      'answered_pct', (select case when (select count(*) from cohort where consent_version >= 2) >= k then round(100.0 * count(*) / (select count(*) from cohort where consent_version >= 2)) end from base),
      'at', (select jsonb_agg(jsonb_build_object('day', m, 'n', case when n >= k then n end,
          'mean', case when n >= k then round(mean, 1) end, 'hi', case when n >= k then round(100.0 * hi / n) end,
          'paired', case when paired >= k then paired end, 'change', case when paired >= k then round(chg, 1) end,
          'improved', case when paired >= k then round(100.0 * up / paired) end) order by m) from rc_rows)),
    'response', jsonb_build_object(
      'months', (select coalesce(jsonb_agg(jsonb_build_object('month', to_char(month, 'YYYY-MM'), 'discharged', discharged,
          'enrolled', case when enrolled >= k then enrolled end,
          'pct', case when enrolled >= k and discharged > 0 then round(100.0 * enrolled / discharged) end) order by month), '[]'::jsonb) from resp),
      'discharged', (select coalesce(sum(discharged), 0) from resp),
      'enrolled', (select case when coalesce(sum(enrolled), 0) >= k then sum(enrolled) end from resp),
      'pct', (select case when coalesce(sum(enrolled), 0) >= k and sum(discharged) > 0 then round(100.0 * sum(enrolled) / sum(discharged)) end from resp)),
    'life', (select jsonb_agg(jsonb_build_object('day', m, 'n', case when n >= k then n end,
        'housing', case when h_n >= k then round(100.0 * h_yes / h_n) end,
        'work', case when w_n >= k then round(100.0 * w_yes / w_n) end,
        'er', case when er_n >= k then round(100.0 * er_yes / er_n) end,
        'legal', case when lg_n >= k then round(100.0 * lg_yes / lg_n) end,
        'readmit', case when rd_n >= k then round(100.0 * rd_yes / rd_n) end) order by m) from life_rows),
    'timing', (select jsonb_build_object('n', case when n >= k then n end,
        'before', case when n >= k then round(100.0 * before / n) end, 'd30', case when n >= k then round(100.0 * d30 / n) end,
        'd90', case when n >= k then round(100.0 * d90 / n) end, 'later', case when n >= k then round(100.0 * later / n) end) from timing)
  ) into res;
  return res;
end $$;

-- How many people a view of the report covers.
create or replace function public.org_cohort_n(p_org uuid, p_program uuid, p_from date) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.org_members m
   where m.org_id = p_org and m.left_at is null and m.discharged_on <= current_date
     and (p_program is null or m.program_id = p_program)
     and (p_from is null or m.discharged_on >= p_from)
$$;

create or replace function public.org_report(p_org uuid, p_program uuid default null, p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  k constant int := 11;
  v_months int;
  v_from date;
  w date;
  n int;
  other int;
  hidden boolean := false;
begin
  if not public.is_org_staff(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_to is not null then raise exception 'unsupported window' using errcode = '22023'; end if;
  -- The portal sends a start date about 3, 6 or 12 months back; it is moved to the start of that month.
  if p_from is not null then
    v_months := round((current_date - p_from) / 30.4);
    if v_months not in (3, 6, 12) then raise exception 'unsupported window' using errcode = '22023'; end if;
    v_from := date_trunc('month', current_date - make_interval(months => v_months))::date;
  end if;

  n := public.org_cohort_n(p_org, p_program, v_from);
  for w in
    select x from unnest(array[
      date_trunc('month', current_date - interval '3 months')::date,
      date_trunc('month', current_date - interval '6 months')::date,
      date_trunc('month', current_date - interval '12 months')::date,
      null::date]) x
  loop
    -- Only views at least as wide as this one: the same window or a longer one (null is all time).
    continue when v_from is null and w is not null;
    continue when v_from is not null and w is not null and w > v_from;
    if w is distinct from v_from then
      other := public.org_cohort_n(p_org, p_program, w);
      if other - n between 1 and k - 1 then hidden := true; end if;
    end if;
    if p_program is not null then
      other := public.org_cohort_n(p_org, null, w);
      if other - n between 1 and k - 1 then hidden := true; end if;
    end if;
  end loop;

  if hidden then
    -- An empty group: every figure comes back withheld, in the shape the portal expects.
    return public.org_report_core(p_org, p_program, 'infinity'::date, null) || jsonb_build_object('overlap_suppressed', true, 'window_from', v_from);
  end if;
  return public.org_report_core(p_org, p_program, v_from, null) || jsonb_build_object('overlap_suppressed', false, 'window_from', v_from);
end $$;

revoke execute on function public.org_cohort_n(uuid, uuid, date) from public, anon, authenticated;
revoke execute on function public.org_report_core(uuid, uuid, date, date) from public, anon, authenticated;
grant execute on function public.org_report_core(uuid, uuid, date, date) to service_role;
revoke execute on function public.org_report(uuid, uuid, date, date) from public, anon;
grant execute on function public.org_report(uuid, uuid, date, date) to authenticated;
