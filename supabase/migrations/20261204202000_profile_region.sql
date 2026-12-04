-- State (US) or country (elsewhere), shown on Pass it on notes the member chooses to sign. Never a city.
alter table public.profiles add column if not exists region text not null default '' check (char_length(region) <= 40);
