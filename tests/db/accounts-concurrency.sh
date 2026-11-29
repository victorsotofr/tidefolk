#!/usr/bin/env bash
set -euo pipefail

# Run after accounts.sql using the same disposable PostgreSQL connection settings.
export PGAPPNAME=tidefolk-account-race
sql() { psql -X -qAt -v ON_ERROR_STOP=1 "$@"; }
rider=00000000-0000-0000-0000-000000000001
spot=concurrent-spot
sql -c "set role authenticated; set request.jwt.claim.sub = '${rider}'; insert into public.saved_spots (spot_id) values ('${spot}');"

sql <<SQL &
begin;
set local role authenticated;
set local request.jwt.claim.sub = '${rider}';
insert into public.spot_riders (spot_id) values ('${spot}');
select pg_advisory_xact_lock(38941);
select pg_sleep(1.5);
commit;
SQL
joining=$!

for (( attempt=0; attempt<30; attempt++ )); do
  if [[ $(sql -c 'select pg_try_advisory_lock(38941)') == f ]]; then break; fi
  sleep 0.05
done
if (( attempt == 30 )); then
  wait "$joining"
  printf '%s\n' 'Concurrent join was not observed in time' >&2
  exit 1
fi

sql -c "set role authenticated; set request.jwt.claim.sub = '${rider}'; update public.rider_profiles set discoverable = false;"
wait "$joining"
[[ $(sql -c "select count(*) from public.spot_riders where spot_id = '${spot}';") == 0 ]]
