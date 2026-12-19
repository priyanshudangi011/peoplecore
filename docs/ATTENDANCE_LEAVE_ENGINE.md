# Attendance & Leave Engine

## Attendance Rules
- All timestamps persisted in UTC (`eventTimeUtc`, `clockInUtc`, `clockOutUtc`).
- Local reporting date derived using the employee's configured IANA timezone (default `Asia/Kolkata`).
- **Overnight shifts** (e.g. `NIGHT-01`, 22:00 → 06:00): morning `CLOCK_OUT` events (< 12:00 local) map back to the shift start date so worked duration computes accurately across midnight.
- Duplicate `clientEventId` submissions are safely deduplicated via `(organizationId, clientEventId)`.
- Overtime accrued in minutes beyond `shift.standardMinutes` (default `480`).
- Missing clock-outs flagged as `MISSING_CLOCK_OUT` and resolved via approved `AttendanceCorrection` workflows.

## Leave Engine & Concurrency Controls
- Supports paid (`CL`, `SL`, `EL`) and unpaid (`LOP`) leave types, plus single-date half-day requests (`0.50` day).
- Weekend exclusion when calculating working days.
- Overlap guard inside the DB transaction rejects conflicting `PENDING` or `APPROVED` date ranges.
- **Row-Level Locking:** `SELECT ... FROM "LeaveBalance" ... FOR UPDATE` serializes concurrent leave submissions and approvals so balances can never become negative or suffer duplicate deductions.
- Immutable `LeaveLedger` tracks every `REQUEST_HOLD`, `APPROVAL_DEBIT`, and `CANCELLATION_CREDIT`.
