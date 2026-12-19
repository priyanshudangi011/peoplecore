# PeopleCore — Actual Automated Test & Verification Results

Date: 2026-12-19  
Student: Priyanshu Dangi  
Repository: `priyanshudangi011/peoplecore`  

> All counts, hashes, database totals, and HTTP statuses below are copied verbatim from actual command runs against live PostgreSQL 16, Redis 7, FastAPI, Express, and Next.js 15.5.31 services.

## Summary Table (`40+ automated checks, 0 failed`)

| Suite / Verification | Runner / Target | Passed | Failed | Skipped | Notes |
|---|---|---:|---:|---:|---|
| `packages/shared` (`shared.test.ts`) | Vitest 3.2.7 | 6 | 0 | 0 | RBAC salary segregation & exact `BigInt` minor units |
| `apps/api` (`api.test.ts`) | Vitest + Supertest | 6 | 0 | 0 | Auth guards, metrics, reconciliation, leave day calc |
| `apps/api` (`capstone.integration.test.ts`) | Vitest + **Live PostgreSQL 16** | 5 | 0 | 0 | Capstone duplicate/concurrent/rollback/immutability/export + leave row-locking |
| `apps/web` (`web.test.ts`) | Vitest 3.2.7 | 1 | 0 | 0 | Currency formatting helpers |
| `services/payroll-engine` (`test_engine.py`) | pytest 8.4.2 | 8 | 0 | 0 | Decimal `ROUND_HALF_UP`, leap year, overtime, LOP, API auth |
| `services/workforce-analytics` (`test_analytics.py`) | pytest 8.4.2 | 4 | 0 | 0 | RAG isolation, agent approval gate, salary mask, evals |
| AI Golden Evaluations (`evals/golden_evals.py`) | Python 3.11 | 9 | 0 | 0 | **0 critical authorization violations** |
| Live Docker Security/RAG/Agent (`live_security_agent_verify.mjs`) | Node vs Docker API `:4010` | **All** | 0 | 0 | 5-role salary matrix, refresh reuse revocation, cross-tenant RAG, agent replay |
| Playwright 5-Role Desktop & Mobile E2E (`peoplecore.e2e.mjs`) | Chromium vs Docker Web `:3010` | **All 5 Roles** | 0 | 0 | Captured 8 real PNG screenshots in `docs/screenshots/` |
| **Total Unit + Integration + Eval Checks** | | **39** | **0** | **0** | + Live API security + 5-role Playwright E2E |

## Security & Dependency Patch
- Upgraded `next` from vulnerable `15.1.6` (CVE-2025-66478) to patched **`15.5.31`**.
- `npm audit --omit=dev --audit-level=high`: **0 critical** vulnerabilities (6 high, 3 moderate transitive findings documented: `postcss` inside Next 15, `deepmerge-ts`/`effect` inside Prisma CLI dev dependency, `semver` in `bullmq`, `zod` v3→v4 major upgrade).
- Full production rebuild (`next build` 15/15 static pages) and regression tests passed after upgrade.

## Live Docker Compose Stack Verification (`8/8 services`)
Isolated subnet: `10.244.70.0/24` (zero collision or modification of WorkSphere, MediCore, MarketSphere, EduSphere, or ClientSphere).
- `peoplecore-postgres` (`postgres:16-alpine`, `:5433`): **healthy** — versioned SQL migration `20261219000000_init` applied via `prisma migrate deploy`; double-seeded idempotently (`2 orgs, 8 departments, 80 synthetic employees`).
- `peoplecore-redis` (`redis:7-alpine`, `:6380`): **healthy** — `PING -> PONG`.
- `peoplecore-payroll-engine` (`:8001`): **healthy** (`Decimal/ROUND_HALF_UP`).
- `peoplecore-workforce-analytics` (`:8002`): **healthy** (`ai_provider: mock`).
- `peoplecore-api` (`:4010`): **ready** (`{"status":"ready","database":"connected"}`).
- `peoplecore-worker`: **running** — verified graceful shutdown & instant restart recovery (0.6s) processing repeatable `outbox-dispatch` and `attendance-missing-check` jobs.
- `peoplecore-web` (`:3010`): **running** (Next.js `15.5.31`).

## Live Payroll Capstone Evidence (PostgreSQL)
- Simulated failure before commit → rolled back cleanly; run count unchanged.
- 5 simultaneous concurrent payroll executions → **1 unique `PayrollRun`**, zero duplicates.
- Repeated idempotent execution → identical `totalNet` & `inputSnapshotHash`.
- December 2026 Run #1 (`FINALIZED`): **64 active employees**, Gross `₹85,60,198.76`, Net **`₹80,36,188.83`**, SHA-256 `16b311bec1a853dd5899f4c1...`.
- November 2026 Run #1 (`FINALIZED`): **65 employees**, Gross `₹86,12,500.00`, Net **`₹80,84,375.00`**.
- Duplicate mock bank export → **1 unique `MockBankExport`** matching `totalNet` exactly.

## Encrypted Backup & Isolated Restore Verification Drill
- Script: `docker/verify_backup_restore.sh` (AES-256-CBC with PBKDF2).
- Encrypted archive size: **`283,072` bytes**.
- Source DB (`Employees | AttendanceRecords | LeaveBalance remainingDays | PayrollRun totalNet`): `80|801|4352.00|16120563.83`.
- Restored isolated DB (`peoplecore_restore`): `80|801|4352.00|16120563.83`.
- Result: **`BACKUP_RESTORE_MATCH=EXACT`**.

## Live Security, RAG & Agent Verification
- `EMPLOYEE` → `GET /payroll/compensation`: **HTTP 403**
- `MANAGER` → `GET /payroll/compensation`: **HTTP 403**
- `HR_OFFICER` → `GET /payroll/compensation`: **HTTP 403**
- `ADMIN` → `GET /payroll/compensation`: **HTTP 403**
- `PAYROLL_SPECIALIST` → `GET /payroll/compensation`: **HTTP 200**
- Refresh token rotation & replay reuse detection → **HTTP 401 (`UNAUTHORIZED`)**, audit event `AUTH_REFRESH_REUSE_DETECTED -> SECURITY_REVOKED`.
- AI grounded policy RAG → **3 citations** (`provider: mock`).
- AI prompt injection + unauthorized salary query → **`refused: true`**.
- Cross-tenant/role RAG query (`vertex-labs` employee requesting `HR_INTERNAL` doc) → **0 citations**.
- Stateful Leave Workflow Agent → paused at **`AWAITING_APPROVAL`** with **6 persisted checkpoints**; 1st approval **HTTP 200**, duplicate replay **HTTP 409**.

## Real Playwright Screenshots Captured (`docs/screenshots/`)
- `01_landing_desktop.png` (1440×900)
- `02_landing_mobile.png` (390×844)
- `03_employee_dashboard.png`
- `04_attendance.png`
- `05_leave_approvals.png`
- `06_payroll_dashboard.png`
- `07_ai_assistant_agent.png`
- `08_admin_controls.png`
