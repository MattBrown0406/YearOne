-- Notes written by an admin are approved on sending (no review needed). The automatic refusals for links and
-- contact details still apply to everyone. Everyone else's notes wait for review, as before.
create or replace function public.community_notes_admin_approve() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.admins where user_id = new.author_id) then
    new.status := 'approved';
    new.reviewed_by := new.author_id;
    new.reviewed_at := now();
    new.review_note := 'Written by an admin';
  end if;
  return new;
end $$;
revoke execute on function public.community_notes_admin_approve() from public, anon, authenticated;
-- Runs after community_notes_screen (triggers fire in name order: limit, screen, then zz_admin).
drop trigger if exists zz_community_notes_admin_approve on public.community_notes;
create trigger zz_community_notes_admin_approve before insert on public.community_notes
  for each row execute function public.community_notes_admin_approve();

-- Writers still can't set the status themselves (only body, signer, region and days are insertable);
-- the triggers decide it, so the insert policy only checks who is writing.
drop policy if exists "community notes: write own" on public.community_notes;
create policy "community notes: write own" on public.community_notes for insert to authenticated
  with check (author_id = (select auth.uid()));
