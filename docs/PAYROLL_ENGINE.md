# PeopleCore Payroll Engine Specification

> **Educational Rules Only (`EDU-RULE-2026-V1`):** These formulas are strictly synthetic and educational. They do not represent statutory tax, PF, ESI, or labor-law compliance.

## Monetary Representation
- Python microservice: `decimal.Decimal` with `getcontext().prec = 28` and `ROUND_HALF_UP` quantization to `0.01`. Passing raw Python `float` is explicitly rejected.
- TypeScript / Express validation: Exact `BigInt` integer minor units (`packages/shared/src/money.ts`).
- PostgreSQL persistence: `DECIMAL(14, 2)` / `DECIMAL(16, 2)`.

## Formulas
1. `Allowances Total = HRA + Transport + Other`
2. `Overtime Pay = ROUND_HALF_UP((overtime_minutes / 60) * overtime_hourly_rate * overtime_multiplier)`
3. `Gross Pay = Basic + Allowances Total + Overtime Pay + Bonus`
4. `Unpaid Leave Deduction = ROUND_HALF_UP((Basic / calendar_days_in_month) * unpaid_leave_days)`
5. `Educational Deduction = ROUND_HALF_UP(Gross Pay * edu_deduction_rate)` (default `0.05` = 5%)
6. `Deductions Total = Unpaid Leave Deduction + Educational Deduction + Fixed Deduction`
7. `Net Pay = max(0.00, Gross Pay - Deductions Total)`

## Capstone Guarantees
- **Canonical SHA-256 Snapshot Hashing** invariant to employee ordering.
- **Idempotency Keys** enforced via unique DB constraint `(organizationId, idempotencyKey)`.
- **Concurrent Execution Protection** via PostgreSQL transaction advisory locks (`pg_advisory_xact_lock`).
- **Immutability** once run status transitions `CALCULATED → REVIEWED → APPROVED → FINALIZED`.
- **Mock Bank Export Idempotency** enforced via unique `payrollRunId` and `exportKey` constraints.

## Offline CLI
```bash
cd services/payroll-engine
python cli.py --input sample_data/sample_payroll.csv --output /tmp/out.json --year 2026 --month 12
```
