# Backup, Retention & Restore Procedures

## Encrypted Backup Strategy
```bash
# Create compressed pg_dump backup and encrypt with AES-256-CBC (PBKDF2)
pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges -f backups/peoplecore_$(date +%Y%m%d).dump
openssl enc -aes-256-cbc -pbkdf2 -salt -in backups/peoplecore_$(date +%Y%m%d).dump -out backups/peoplecore_$(date +%Y%m%d).dump.enc -pass env:BACKUP_PASSPHRASE
rm backups/peoplecore_$(date +%Y%m%d).dump
```

## Retention Policy (Documented Target)
- Daily encrypted backups retained for 7 days.
- Weekly snapshots retained for 4 weeks.
- Monthly pre-payroll snapshots retained for 12 months (synthetic environment target).

## Restore Verification Checklist
1. Decrypt to an isolated temporary database (never overwrite production).
2. Restore with `pg_restore --clean --if-exists`.
3. Compare row counts and exact monetary sums:
   - `Employee` count
   - `AttendanceRecord` count
   - `LeaveRequest` & `LeaveBalance` sums
   - `PayrollRun.totalGross`, `PayrollRun.totalDeductions`, `PayrollRun.totalNet`

> **Free-tier Limitation Note:** Managed private VPC database networking, automated encrypted off-site PITR backups, and multi-region retention typically require paid hosting tiers. Local Docker / isolated restore drills are verified; cloud managed backup gaps are reported transparently.
