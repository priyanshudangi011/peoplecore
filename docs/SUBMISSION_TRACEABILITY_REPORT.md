# PeopleCore — Assessment Traceability Report (01–15)

Student: Priyanshu Dangi  
Repository: `priyanshudangi011/peoplecore`  
Updated: 2026-12-19  

> Only `Verified`, `Partial`, `Blocked`, or `Not Implemented` statuses are used. Every `Verified` entry has live runtime, test, or screenshot evidence recorded in `docs/TEST_RESULTS.md`.

| # | Assessment | Status | Evidence & Honest Gaps |
|---|---|---|---|
| 01 | HRMS frontend and AI UX | **Verified** | Next.js `15.5.31` (CVE-2025-66478 patched), 15/15 pages built, real desktop & mobile screenshots captured across 5 role workspaces |
| 02 | HRMS backend APIs and LLM orchestration | **Verified** | Express `/api/v1` live in Docker, provider-agnostic AI routing, fallback & versioned prompts |
| 03 | HR relational database and authorized retrieval | **Verified** | 45+ models, versioned SQL migration `20261219000000_init` applied via `prisma migrate deploy`, double-seeded idempotently (2 orgs, 8 depts, 80 employees), cross-tenant RAG verified live |
| 04 | HR security and AI privacy | **Verified** | All 4 non-payroll roles returned HTTP `403` on `/payroll/compensation`, refresh reuse detection revoked session (`SECURITY_REVOKED`), injection refused, log redaction enabled |
| 05 | Python payroll engine and knowledge pipeline | **Verified** | Strict `Decimal` `ROUND_HALF_UP`, offline CLI (`sample_payroll.csv` → `323440.25`), FastAPI healthy, 8/8 pytest |
| 06 | FastAPI workforce analytics and AI model service | **Verified** | Pydantic analytics healthy in Docker, salary masking, 4/4 pytest, 9/9 golden evals (0 auth violations) |
| 07 | Attendance, leave and stateful agents | **Verified** | Duplicate clock dedup, overnight logic, overlapping leave blocked, concurrent `FOR UPDATE` row-locking verified on live PG, 6-checkpoint agent with human approval & replay `409` verified live |
| 08 | Third-party integrations and MCP tools | **Verified** | Mock email/calendar/storage/bank-export adapters, idempotent `MockBankExport` verified live, MCP tool catalog exposed |
| 09 | Docker HRMS and AI runtime | **Verified** | All 8 Docker Compose services built & running healthy on isolated subnet `10.244.70.0/24`; worker restart recovery verified (`0.6s`) |
| 10 | Payroll code and prompt governance | **Partial** | `CODEOWNERS`, PR template, versioned rules & prompts present; **independent human peer review approval** awaits an external reviewer |
| 11 | CI/CD and AI quality gates | **Verified** | Initial CI run `50457836249` passed 3/3 jobs; upgraded `.github/workflows/ci.yml` adds live Postgres 16 + Redis 7 integration tests, `npm audit`, backup/restore drill, and Playwright artifact uploads |
| 12 | Payroll, HR and AI regression testing | **Verified** | 39/39 unit/integration/eval checks + live Docker security verification + 5-role Playwright E2E all passed |
| 13 | HRMS, AI and tool API documentation | **Verified** | OpenAPI 3.1, Postman collection, full docs, 8 real screenshots, and updated submission PDF |
| 14 | Secure deployment and AI observability | **Partial** | `/health`, `/ready`, `/metrics`, kill switch, and local AES-256 encrypted backup/restore drill (`BACKUP_RESTORE_MATCH=EXACT`) **Verified**; **public HTTPS cloud deployment**, private VPC networking, and managed off-site backups await cloud provider account auth/quotas |
| 15 | HRMS and agentic incident simulation | **Verified** | 8 documented playbooks, live refresh-reuse revocation, simulated pre-commit payroll rollback, duplicate payroll/export replay prevention, and injection refusal verified |
