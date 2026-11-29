\set ON_ERROR_STOP on
-- Run against an empty, disposable database. These functions model the JWT claims supplied by Supabase.
create role anon;
create role authenticated;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
$$;
grant usage on schema auth to authenticated, anon;
\ir ../../supabase/migrations/202611290001_accounts.sql
\ir ../../supabase/migrations/202611290002_delete_account.sql

create function pg_temp.assert(value boolean, message text) returns void language plpgsql as $$
begin
  if value is distinct from true then raise exception '%', message; end if;
end
$$;

insert into auth.users values
  ('00000000-0000-0000-0000-000000000001'),
  ('00000000-0000-0000-0000-000000000002');
insert into public.sponsorships (brand, headline, destination, starts_at, ends_at, active) values
  ('Active', 'Surf gear', 'https://example.test', now() - interval '1 hour', now() + interval '1 hour', true),
  ('Paused', 'Surf gear', 'https://example.test', now() - interval '1 hour', now() + interval '1 hour', false),
  ('Expired', 'Surf gear', 'https://example.test', now() - interval '2 hours', now() - interval '1 hour', true);

set role anon;
select pg_temp.assert((select array_agg(brand) from public.sponsorships) = array['Active'], 'Anonymous sponsorship selection');
do $$ begin
  perform * from public.private_lists;
  raise exception 'Anonymous list access succeeded';
exception when insufficient_privilege then null; end $$;
reset role;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';

insert into public.rider_profiles (handle, discoverable) values ('first_rider', true);
insert into public.saved_spots (spot_id, alert_style) values ('anchor-point', 'surf');
insert into public.saved_spots (spot_id) values ('anchor-point') on conflict do nothing;
select pg_temp.assert((select alert_style from public.saved_spots) = 'surf', 'Bookmark retry erased an alert');
insert into public.private_lists (id, name) values ('10000000-0000-0000-0000-000000000001', 'Weekends');
do $$ begin
  insert into public.private_lists (name) values ('weekends');
  raise exception 'Duplicate list name succeeded';
exception when unique_violation then null; end $$;
insert into public.private_list_spots (list_id, spot_id) values ('10000000-0000-0000-0000-000000000001', 'anchor-point');
insert into public.spot_riders (spot_id) values ('anchor-point');
insert into public.spot_riders (spot_id) values ('anchor-point') on conflict do nothing;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
select pg_temp.assert((select count(*) from public.saved_spots) = 0, 'Read another account bookmarks');
select pg_temp.assert((select count(*) from public.private_lists) = 0, 'Read another account lists');
select pg_temp.assert((select count(*) from public.private_list_spots) = 0, 'Read another account list spots');
select pg_temp.assert((select count(*) from public.spot_riders) = 1, 'Opt-in rider is not visible');

insert into public.rider_follows (rider_id) values ('00000000-0000-0000-0000-000000000001');
insert into public.rider_follows (rider_id) values ('00000000-0000-0000-0000-000000000001') on conflict do nothing;
select pg_temp.assert((select count(*) from public.rider_follows) = 1, 'Follow retry is not idempotent');
insert into public.saved_spots (spot_id) values ('anchor-point');
do $$ begin
  insert into public.private_list_spots (list_id, spot_id) values ('10000000-0000-0000-0000-000000000001', 'anchor-point');
  raise exception 'Cross-account membership added';
exception when foreign_key_violation then null; end $$;
do $$ begin
  insert into public.saved_spots (user_id, spot_id) values ('00000000-0000-0000-0000-000000000001', 'tamri');
  raise exception 'Cross-account write succeeded';
exception when insufficient_privilege then null; end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
set request.jwt.claims = '{"client_id":"agent-test"}';
select pg_temp.assert((select count(*) from public.saved_spots) = 0, 'Third-party token read private bookmarks');
select pg_temp.assert((select count(*) from public.private_lists) = 0, 'Third-party token read private lists');
do $$ begin
  insert into public.saved_spots (spot_id) values ('tamri');
  raise exception 'Third-party write succeeded';
exception when insufficient_privilege then null; end $$;
reset request.jwt.claims;

update public.rider_profiles set discoverable = false;
select pg_temp.assert((select count(*) from public.spot_riders) = 0, 'Withdrawing discovery left old affiliations');
do $$ begin
  insert into public.spot_riders (spot_id) values ('anchor-point');
  raise exception 'Private profile joined a spot';
exception when raise_exception then
  if sqlerrm <> 'Rider profile must be discoverable' then raise; end if;
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
select pg_temp.assert((select count(*) from public.rider_profiles) = 0, 'Hidden rider remains visible to followers');
select pg_temp.assert((select count(*) from public.spot_riders) = 0, 'Hidden affiliation remains visible');

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
update public.rider_profiles set discoverable = true;
select pg_temp.assert((select count(*) from public.spot_riders) = 0, 'Re-enabling discovery republished old affiliations');
insert into public.spot_riders (spot_id) values ('anchor-point');
delete from public.saved_spots where spot_id = 'anchor-point';
update public.saved_spots set alert_style = 'wave' where spot_id = 'anchor-point';
select pg_temp.assert((select count(*) from public.saved_spots) = 0, 'Alert update restored a deleted spot');
select pg_temp.assert((select count(*) from public.spot_riders) = 0, 'Unsave did not remove the affiliation');
select pg_temp.assert((select count(*) from public.private_list_spots) = 0, 'Unsave orphaned a private list member');
-- Account deletion: anonymous and delegated callers are refused, a rider removes only their own data.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
insert into public.saved_spots (spot_id) values ('tamri');
insert into public.private_lists (name) values ('Rider two');
set request.jwt.claims = '{"client_id":"agent-test"}';
do $$ begin
  perform public.delete_own_account();
  raise exception 'Third-party token deleted an account';
exception when insufficient_privilege then null; end $$;
reset request.jwt.claims;
select public.delete_own_account();
reset role;
select pg_temp.assert(not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-000000000002'), 'Account was not deleted');
select pg_temp.assert(not exists (select 1 from public.saved_spots where user_id = '00000000-0000-0000-0000-000000000002'), 'Deleted account kept bookmarks');
select pg_temp.assert(not exists (select 1 from public.private_lists where user_id = '00000000-0000-0000-0000-000000000002'), 'Deleted account kept lists');
select pg_temp.assert(exists (select 1 from auth.users where id = '00000000-0000-0000-0000-000000000001'), 'Deletion removed another account');
set role anon;
do $$ begin
  perform public.delete_own_account();
  raise exception 'Anonymous caller deleted an account';
exception when insufficient_privilege then null; end $$;
reset role;
