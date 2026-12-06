-- Outcomes report: count someone toward a milestone only if they had joined the program by then. A person who joined
-- Year One 40 days after discharge can't report on day 30, so they're left out of day 30 (not counted as lost) and
-- counted from day 60 on. Everyone else is unchanged: anyone enrolled who stops sharing still counts as lost.
create or replace function public.org_report(p_org uuid, p_program uuid default null, p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  k constant int := 11;
  res jsonb;
begin
  if not public.is_org_staff(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  with cohort as (
    select m.id, (current_date - m.discharged_on) as elapsed,
           greatest(0, (m.consented_at at time zone 'utc')::date - m.discharged_on) as joined_d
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
  )
  select jsonb_build_object(
    'min_group', k,
    'cohort', (select count(*) from cohort),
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
    'seven3_pct', (select case when n >= k then round(100.0 * three / n) end from sev)
  ) into res;
  return res;
end $$;
