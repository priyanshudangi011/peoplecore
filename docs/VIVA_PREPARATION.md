# PeopleCore Viva Preparation Guide

Student: Priyanshu Dangi

1. **Why keep Express as primary authority instead of letting FastAPI write to PostgreSQL?**
   Single source of transactional truth, centralized RBAC/tenant enforcement, and exact reconciliation checks (`validatePayrollResultIntegrity`) before any payroll row commits.
2. **Why `Decimal` in Python and `BigInt` minor units in TypeScript?**
   IEEE-754 floating-point arithmetic cannot represent `0.1 + 0.2 = 0.3` exactly. Using `Decimal` (`ROUND_HALF_UP`) and integer minor units guarantees penny-exact payroll math.
3. **Why doesn't ADMIN have unrestricted salary access?**
   Separation of duties (least privilege). Platform administrators manage users, audit logs, prompts, and the AI kill switch; only `PAYROLL_SPECIALIST` accesses org-wide compensation.
4. **How do concurrent leave approvals stay consistent?**
   Inside a Prisma DB transaction, `SELECT ... FROM "LeaveBalance" ... FOR UPDATE` locks the employee's balance row so competing requests serialize cleanly and cannot go negative.
5. **How does the payroll capstone stop duplicate runs?**
   Three layers: (a) idempotency key lookup, (b) PostgreSQL transaction advisory lock `pg_advisory_xact_lock`, and (c) unique composite DB constraints on both `idempotencyKey` and canonical SHA-256 `inputSnapshotHash`.
6. **How is refresh token reuse stopped?**
   Every refresh token is stored as a SHA-256 hash inside a session family. Replaying a previously rotated/revoked token revokes the entire session family immediately.
7. **How does the AI agent stay safe?**
   Explicit state machine checkpoints in PostgreSQL, pre-retrieval tenant+role+revocation filters, forbidden autonomous actions, and a mandatory `AWAITING_HUMAN_APPROVAL` gate before write tools execute.
