# PeopleCore — Assessment Traceability Report (01–15)

Student: Priyanshu Dangi  
Repository: `priyanshudangi011/peoplecore`  

> **Rule:** Only `Verified`, `Partial`, `Blocked`, or `Not Implemented` statuses are used. `Verified` requires real runtime/test evidence. Updated continuously as verification completes.

| # | Assessment | Status | Primary Evidence |
|---|---|---|---|
| 01 | HRMS frontend and AI UX | Partial | Next.js 15 app, landing page, dark/light themes, 5 role workspaces, AI assistant & agent UI (build/screenshot verification pending) |
| 02 | HRMS backend APIs and LLM orchestration | Partial | Express `/api/v1` REST modules, provider-agnostic AI routing, fallback & prompt versioning |
| 03 | HR relational database and authorized retrieval | Partial | Normalized 45+ model Prisma schema, tenant constraints, idempotent seed (2 orgs, 8 depts, 80 employees), RBAC RAG |
| 04 | HR security and AI privacy | Partial | Rotating refresh tokens + reuse detection, RBAC salary segregation, offboarding revocation, log redaction, prompt injection defense |
| 05 | Python payroll engine and knowledge pipeline | Partial | `services/payroll-engine` Decimal engine, FastAPI, CLI, CSV/JSON, pytest |
| 06 | FastAPI workforce analytics and AI model service | Partial | `services/workforce-analytics` Pydantic contracts, transparent metrics, AI service, pytest |
| 07 | Attendance, leave and stateful agents | Partial | Overnight shifts, row-locked leave balances, bounded state machine agent + PostgreSQL checkpoints |
| 08 | Third-party integrations and MCP tools | Partial | Mock email/calendar/storage/bank-export adapters, idempotency, MCP tool catalog |
| 09 | Docker HRMS and AI runtime | Partial | Multi-stage non-root Dockerfiles & full `docker-compose.yml` (runtime test pending) |
| 10 | Payroll code and prompt governance | Partial | `CODEOWNERS`, PR template, versioned rules & prompts (peer review requires independent reviewer) |
| 11 | CI/CD and AI quality gates | Partial | `.github/workflows/ci.yml` running TS build, typecheck, Vitest, pytest, golden evals, Docker build |
| 12 | Payroll, HR and AI regression testing | Partial | Vitest, Supertest, pytest, golden eval harness (execution pending) |
| 13 | HRMS, AI and tool API documentation | Verified | OpenAPI 3.1 (`docs/openapi.yaml`), Postman collection (`docs/postman_collection.json`), architecture/payroll/AI docs |
| 14 | Secure deployment and AI observability | Partial | `/health`, `/ready`, `/metrics`, kill switch, backup script; cloud deployment & managed encrypted backups pending |
| 15 | HRMS and agentic incident simulation | Partial | 8 documented playbooks & automated test guards in `docs/INCIDENT_REPORTS.md` |
