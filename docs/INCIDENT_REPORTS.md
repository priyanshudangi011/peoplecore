# PeopleCore Controlled Incident Simulation Playbooks & Reports

All simulations use isolated synthetic datasets and never affect real individuals or financial systems.

| # | Scenario | Detection | Containment & Recovery | Regression Control |
|---|---|---|---|---|
| 1 | Incorrect payroll totals | Express `validatePayrollResultIntegrity` BigInt check fails before commit | Transaction rolls back; run never persisted; root cause traced to rule version | `test_exact_overtime_and_unpaid_leave_math` + `api.test.ts` reconciliation test |
| 2 | Duplicate payroll execution | Unique `(organizationId, idempotencyKey)` + advisory lock | Returns existing run (`idempotentReplay=true`); record count unchanged | Capstone duplicate & concurrent test suite |
| 3 | Attendance discrepancy | Overnight shift or missing `CLOCK_OUT` flags `MISSING_CLOCK_OUT` | Employee submits `AttendanceCorrection`; manager reviews & approves | `recordClockEvent` overnight date attribution logic |
| 4 | Unauthorized salary access | RBAC middleware (`403 FORBIDDEN`) + AI refusal filter | Blocked before DB read / prompt injection; logged in `AuditLog` | `shared.test.ts` + `EVAL-02/03` golden evals |
| 5 | Failed scheduled job | `JobExecution` status `FAILED` + queue monitoring | BullMQ retries with backoff; outbox events remain `QUEUED` | Worker `JobExecution` persistence & restart recovery |
| 6 | AI provider outage | Timeout / HTTP failure in `pythonClients.ts` | Graceful degraded fallback message; core HRMS unaffected | `callAiChat` fallback handler + `aiFallbacksTotal` metric |
| 7 | Unsafe agent proposal | Agent detects invalid dates, overlap, or insufficient balance | Transitions to `ESCALATED` without creating write record | `test_agent_escalates_insufficient_balance_and_requires_approval` |
| 8 | Prompt regression / degraded retrieval | Golden eval harness detects drop below 100% pass or auth violation | Toggle `ai_kill_switch` or activate prior `PromptVersion` (`v0.9.0`) | CI gate runs `evals/golden_evals.py` on every push |
