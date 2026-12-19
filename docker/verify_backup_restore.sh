#!/bin/sh
set -eu

BACKUP_PASS="${BACKUP_PASS:-synth-drill-pass-2026}"
export BACKUP_PASS

if ! command -v openssl >/dev/null 2>&1; then
  apk add --no-cache openssl >/dev/null 2>&1
fi

pg_dump -U peoplecore -d peoplecore --format=custom --no-owner --no-privileges -f /tmp/pc.dump
openssl enc -aes-256-cbc -pbkdf2 -salt -in /tmp/pc.dump -out /tmp/pc.dump.enc -pass env:BACKUP_PASS
rm -f /tmp/pc.dump

ENC_BYTES=$(wc -c < /tmp/pc.dump.enc | tr -d ' ')
echo "ENC_BYTES=${ENC_BYTES}"

openssl enc -d -aes-256-cbc -pbkdf2 -in /tmp/pc.dump.enc -out /tmp/pc_restore.dump -pass env:BACKUP_PASS
dropdb -U peoplecore --if-exists peoplecore_restore
createdb -U peoplecore peoplecore_restore
pg_restore -U peoplecore -d peoplecore_restore --no-owner --no-privileges /tmp/pc_restore.dump

QUERY='SELECT (SELECT count(*) FROM "Employee") || '\''|'\'' || (SELECT count(*) FROM "AttendanceRecord") || '\''|'\'' || (SELECT coalesce(sum("remainingDays"),0) FROM "LeaveBalance") || '\''|'\'' || (SELECT coalesce(sum("totalNet"),0) FROM "PayrollRun");'
SRC=$(psql -U peoplecore -d peoplecore -t -A -c "$QUERY")
DST=$(psql -U peoplecore -d peoplecore_restore -t -A -c "$QUERY")

echo "SOURCE=${SRC}"
echo "RESTORED=${DST}"
if [ "$SRC" = "$DST" ]; then
  echo "BACKUP_RESTORE_MATCH=EXACT"
else
  echo "BACKUP_RESTORE_MATCH=MISMATCH"
  exit 1
fi

rm -f /tmp/pc.dump.enc /tmp/pc_restore.dump
dropdb -U peoplecore peoplecore_restore
