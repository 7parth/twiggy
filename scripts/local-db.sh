#!/bin/sh
# Run from the project root. Only starts a private project cluster, never a system service.
set -eu
umask 077
root="$PWD/.local"
mkdir -p "$root"
chmod 700 "$root"
if [ "${1:-start}" = stop ]; then
    exec pg_ctl -D "$root/pg" -m fast -w stop
fi
if [ ! -f "$root/pg/PG_VERSION" ]; then
    initdb -U twiggy --encoding=UTF8 --locale=C --auth-local=trust --auth-host=reject -D "$root/pg"
fi
if ! pg_ctl -D "$root/pg" status >/dev/null; then
    pg_ctl -D "$root/pg" -l "$root/postgres.log" -o "-c listen_addresses='' -k \"$root\" -p 55437" -w start
fi
for db in twiggy twiggy_test; do
    if ! psql -U twiggy -h "$root" -p 55437 postgres -Atc "SELECT 1 FROM pg_database WHERE datname='$db'" | grep -qx 1; then
        createdb -U twiggy -h "$root" -p 55437 "$db"
    fi
done
if [ ! -e .env ]; then
    {
        printf 'DATABASE_URL=postgresql+psycopg://twiggy@/twiggy?host=%s&port=55437\n' "$root"
        printf 'TEST_DATABASE_URL=postgresql+psycopg://twiggy@/twiggy_test?host=%s&port=55437\n' "$root"
        printf 'SERVICE_SECRET=%s\nDELEGATION_SECRET=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)"
    } > .env
else
    printf 'Existing .env preserved. Check its database URLs before migrating.\n'
fi
