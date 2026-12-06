-- is_org_staff is only used inside the report functions; nobody needs to call it directly.
revoke execute on function public.is_org_staff(uuid) from authenticated, anon, public;
