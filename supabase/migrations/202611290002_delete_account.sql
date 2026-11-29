-- Riders can delete their own account from the app. Account rows cascade from auth.users.
-- Delegated OAuth clients (agents) cannot call it: deletion requires a first-party session.
create function public.delete_own_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  rider uuid := auth.uid();
begin
  if rider is null or (auth.jwt() ->> 'client_id') is not null then
    raise exception 'A signed-in first-party session is required' using errcode = '42501';
  end if;
  delete from auth.users where id = rider;
end
$$;

revoke all on function public.delete_own_account() from public, anon;
grant execute on function public.delete_own_account() to authenticated;
