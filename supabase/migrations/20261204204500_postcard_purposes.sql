-- Three kinds of message a contributor can send:
--   postcard     encouragement, delivered as a reward on a kept day
--   milestone    a letter sealed until open_at_days of the current run
--   hard_moment  available any time from Support and the routine for obsessive thoughts about returning to use
alter table public.postcards add column if not exists purpose text not null default 'postcard'
  check (purpose in ('postcard','milestone','hard_moment'));
alter table public.postcards add column if not exists open_at_days int
  check (open_at_days in (30,60,90,180,270,365));
alter table public.postcards add constraint postcards_purpose_milestone
  check ((purpose = 'milestone') = (open_at_days is not null));
-- Milestone letters can be longer than postcards.
alter table public.postcards drop constraint if exists postcards_body_check;
alter table public.postcards add constraint postcards_body_check check (char_length(body) <= 4000);
create index if not exists postcards_owner_purpose_idx on public.postcards (owner_id, purpose) where status = 'ready';
