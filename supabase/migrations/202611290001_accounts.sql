begin;

create table public.rider_profiles (
  id uuid primary key default auth.uid() references auth.users on delete cascade,
  handle text not null check (handle ~ '^[a-z0-9_]{3,24}$'),
  discoverable boolean not null default false
);

create unique index rider_profiles_discoverable_handle
  on public.rider_profiles (handle) where discoverable;

create table public.saved_spots (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  spot_id text not null check (char_length(spot_id) between 1 and 160),
  personal_name text check (char_length(personal_name) between 1 and 100),
  personal_timezone text check (char_length(personal_timezone) between 1 and 100),
  alert_style text check (alert_style in ('surf', 'wave', 'freeride')),
  primary key (user_id, spot_id),
  check ((personal_name is not null) = (spot_id like 'pin-%'))
);

create table public.private_lists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  created_at timestamptz not null default now(),
  unique (user_id, id)
);

create index private_lists_owner_date on public.private_lists (user_id, created_at);
create unique index private_lists_owner_name on public.private_lists (user_id, lower(btrim(name)));

create table public.private_list_spots (
  user_id uuid not null default auth.uid(),
  list_id uuid not null,
  spot_id text not null,
  primary key (user_id, list_id, spot_id),
  foreign key (user_id, list_id) references public.private_lists (user_id, id) on delete cascade,
  foreign key (user_id, spot_id) references public.saved_spots (user_id, spot_id) on delete cascade
);

create index private_list_spots_bookmark on public.private_list_spots (user_id, spot_id);

create table public.rider_follows (
  follower_id uuid not null default auth.uid() references auth.users on delete cascade,
  rider_id uuid not null references public.rider_profiles on delete cascade,
  primary key (follower_id, rider_id),
  check (follower_id <> rider_id)
);

create index rider_follows_rider on public.rider_follows (rider_id);

create table public.spot_riders (
  rider_id uuid not null default auth.uid() references public.rider_profiles on delete cascade,
  spot_id text not null check (char_length(spot_id) between 1 and 160 and spot_id not like 'pin-%'),
  primary key (rider_id, spot_id),
  foreign key (rider_id, spot_id) references public.saved_spots (user_id, spot_id) on delete cascade
);

create index spot_riders_spot on public.spot_riders (spot_id, rider_id);

create table public.sponsorships (
  id uuid primary key default gen_random_uuid(),
  brand text not null check (char_length(brand) between 1 and 48),
  headline text not null check (char_length(headline) between 1 and 80),
  destination text not null check (destination ~ '^https://[a-zA-Z0-9]' and char_length(destination) <= 1024),
  activity text check (activity in ('surf', 'windsurf')),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  active boolean not null default false
);

alter table public.rider_profiles enable row level security;
alter table public.saved_spots enable row level security;
alter table public.private_lists enable row level security;
alter table public.private_list_spots enable row level security;
alter table public.rider_follows enable row level security;
alter table public.spot_riders enable row level security;
alter table public.sponsorships enable row level security;

revoke all on public.rider_profiles, public.saved_spots, public.private_lists, public.private_list_spots,
  public.rider_follows, public.spot_riders, public.sponsorships from public, anon, authenticated;
grant select, insert, update on public.rider_profiles to authenticated;
grant select, insert, update, delete on public.saved_spots, public.private_lists, public.private_list_spots to authenticated;
grant select, insert, delete on public.rider_follows, public.spot_riders to authenticated;
grant select on public.sponsorships to anon, authenticated;

-- Native web and iOS sessions use these policies. OAuth clients will require a dedicated, scoped interface.
create policy first_party_profiles on public.rider_profiles as restrictive to authenticated
  using (((select auth.jwt()) ->> 'client_id') is null) with check (((select auth.jwt()) ->> 'client_id') is null);
create policy first_party_bookmarks on public.saved_spots as restrictive to authenticated
  using (((select auth.jwt()) ->> 'client_id') is null) with check (((select auth.jwt()) ->> 'client_id') is null);
create policy first_party_lists on public.private_lists as restrictive to authenticated
  using (((select auth.jwt()) ->> 'client_id') is null) with check (((select auth.jwt()) ->> 'client_id') is null);
create policy first_party_list_spots on public.private_list_spots as restrictive to authenticated
  using (((select auth.jwt()) ->> 'client_id') is null) with check (((select auth.jwt()) ->> 'client_id') is null);
create policy first_party_follows on public.rider_follows as restrictive to authenticated
  using (((select auth.jwt()) ->> 'client_id') is null) with check (((select auth.jwt()) ->> 'client_id') is null);
create policy first_party_spot_riders on public.spot_riders as restrictive to authenticated
  using (((select auth.jwt()) ->> 'client_id') is null) with check (((select auth.jwt()) ->> 'client_id') is null);

create policy list_owner on public.private_lists to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy list_spots_owner on public.private_list_spots to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy saved_spot_owner on public.saved_spots to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy visible_rider_profiles on public.rider_profiles for select to authenticated
  using (discoverable or id = (select auth.uid()));
create policy create_own_rider_profile on public.rider_profiles for insert to authenticated
  with check (id = (select auth.uid()));
create policy update_own_rider_profile on public.rider_profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy read_own_follows on public.rider_follows for select to authenticated
  using (follower_id = (select auth.uid()));
create policy follow_discoverable_rider on public.rider_follows for insert to authenticated
  with check (follower_id = (select auth.uid()) and exists (
    select 1 from public.rider_profiles p where p.id = rider_id and p.discoverable));
create policy unfollow_rider on public.rider_follows for delete to authenticated
  using (follower_id = (select auth.uid()));

create policy visible_spot_riders on public.spot_riders for select to authenticated
  using (rider_id = (select auth.uid()) or exists (
    select 1 from public.rider_profiles p where p.id = rider_id and p.discoverable));
create policy join_spot_riders on public.spot_riders for insert to authenticated
  with check (rider_id = (select auth.uid()) and exists (
    select 1 from public.rider_profiles p where p.id = rider_id and p.discoverable));
create policy leave_spot_riders on public.spot_riders for delete to authenticated
  using (rider_id = (select auth.uid()));

create policy current_sponsors on public.sponsorships for select to anon, authenticated
  using (active and starts_at <= now() and ends_at > now());

-- Withdrawing consent removes affiliations so re-enabling discovery doesn't republish old spots.
create function public.clear_spot_riders_when_hidden() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  delete from public.spot_riders where rider_id = old.id;
  return new;
end;
$$;

create trigger remove_hidden_rider_affiliations
after update of discoverable on public.rider_profiles for each row
when (old.discoverable and not new.discoverable)
execute function public.clear_spot_riders_when_hidden();

-- Lock the profile through a join so hiding it and joining can't leave a dormant affiliation.
create function public.lock_rider_visibility() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.rider_profiles where id = new.rider_id and discoverable for share
  ) then
    raise exception 'Rider profile must be discoverable';
  end if;
  return new;
end;
$$;

revoke all on function public.lock_rider_visibility() from public, anon, authenticated;
create trigger ensure_rider_visible before insert on public.spot_riders
for each row execute function public.lock_rider_visibility();

commit;
