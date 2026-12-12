#!/usr/bin/env bash
# Apply migrations 0001-0003 and the verification suite to a throwaway
# PostgreSQL container. Needs Docker running. Never touches Supabase.
set -u

CONTAINER=at-sql-test
DB=attendance_test
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

docker rm -f "$CONTAINER" > /dev/null 2>&1
docker run -d --name "$CONTAINER" \
  -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB="$DB" postgres:17-alpine > /dev/null

# initdb starts and stops a temporary server, so wait for a real query.
for _ in $(seq 1 60); do
  docker exec "$CONTAINER" psql -U postgres -d "$DB" -c 'select 1' > /dev/null 2>&1 && break
  sleep 1
done

status=0

for file in \
  "tests/local/00_stubs.sql" \
  "migrations/0001_foundation.sql" \
  "migrations/0002_academics.sql" \
  "migrations/0003_calendar_reviews_storage.sql"; do
  echo "=== $file"
  if ! docker exec -i "$CONTAINER" psql -U postgres -d "$DB" -v ON_ERROR_STOP=1 -q \
       < "$ROOT/$file"; then
    echo "FAILED: $file"
    status=1
    break
  fi
done

if [ "$status" -eq 0 ]; then
  echo "=== tests/local/10_verify.sql"
  docker exec -i "$CONTAINER" psql -U postgres -d "$DB" -v ON_ERROR_STOP=1 \
    < "$ROOT/tests/local/10_verify.sql" || status=1
fi

exit "$status"
