-- The monthly center report runs from the database scheduler on the 1st of each month. The job and the function
-- share a random secret kept in a table no app user can read (the server reads it with the service role).
create extension if not exists pg_cron;
create extension if not exists pg_net schema extensions;

create table if not exists public.job_secrets (name text primary key, value text not null);
alter table public.job_secrets enable row level security;
revoke all on public.job_secrets from anon, authenticated;
insert into public.job_secrets (name, value) values ('cron', encode(extensions.gen_random_bytes(24), 'hex')) on conflict (name) do nothing;

select cron.unschedule('monthly-center-reports') where exists (select 1 from cron.job where jobname = 'monthly-center-reports');
select cron.schedule('monthly-center-reports', '17 13 1 * *', $job$
  select net.http_post(
    url := 'https://akrfdndkswugtncxvbfp.supabase.co/functions/v1/monthly-report',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', (select value from public.job_secrets where name = 'cron')),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000)
$job$);
