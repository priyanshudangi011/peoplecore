#!/usr/bin/env bash
set -euo pipefail

# Isolated encrypted backup script for PeopleCore PostgreSQL
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR=${BACKUP_DIR:-./backups}
mkdir -p "$BACKUP_DIR"

DUMP_FILE="${BACKUP_DIR}/peoplecore_${TIMESTAMP}.dump"
ENC_FILE="${DUMP_FILE}.enc"

: "${DATABASE_URL:?DATABASE_URL is required}"
: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE is required}"

pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges -f "$DUMP_FILE"
openssl enc -aes-256-cbc -pbkdf2 -salt -in "$DUMP_FILE" -out "$ENC_FILE" -pass env:BACKUP_PASSPHRASE
rm -f "$DUMP_FILE"
sha256sum "$ENC_FILE" > "${ENC_FILE}.sha256"

echo "Encrypted backup created: ${ENC_FILE}"
