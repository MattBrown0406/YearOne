-- More recovery paths: Celebrate Recovery, Recovery Dharma / Refuge, LifeRing, Women for Sobriety, Wellbriety.
alter table public.profiles drop constraint if exists profiles_recovery_path_check;
alter table public.profiles add constraint profiles_recovery_path_check
  check (recovery_path in ('12step','celebrate','dharma','smart','lifering','wfs','wellbriety','faith','other'));
