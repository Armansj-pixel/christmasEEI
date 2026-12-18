-- The function is invoked by the database event trigger, not by application users.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
