# PeopleCore — Assessment Traceability Report (01–15)

Student: Priyanshu Dangi  
Repository: `https://github.com/priyanshudangi011/peoplecore`  
Live Frontend: `https://peoplecore-web-sm17.onrender.com`  
Live Express API: `https://peoplecore-api-pja8.onrender.com`  
Live Python Service: `https://peoplecore-python-unified.onrender.com`  
Governance Review PR: `https://github.com/priyanshudangi011/peoplecore/pull/1`  
Updated: 2026-12-19  

> Only `Verified`, `Partial`, `Blocked`, or `Not Implemented` statuses are used. `Assessment 10` remains **Partial** until an independent human reviewer approves PR #1. `Assessment 14` remains **Partial** because free-tier quotas/plans do not provide independent cloud TLS Redis, private VPC networking, or multi-month managed off-site backups.

| # | Assessment | Status | Verified Evidence & Honest Notes |
|---|---|---|---|
| 01 | HRMS frontend and AI UX | **Verified** | Live HTTPS on Render (`next@15.5.31`, CVE-2025-66478 patched), 15/15 pages, `SafeMarkdown` fix verified in screenshot `07_ai_assistant_agent.png` (PR #1) |
| 02 | HRMS backend APIs and LLM orchestration | **Verified** | Live Express API (`/ready` connected to Neon PG 16), provider-agnostic AI routing, fallback & prompt versioning |
| 03 | HR relational database and authorized retrieval | **Verified** | Versioned SQL migration `20261219000000_init` applied on both Docker PG 16 and Neon PG 16 (`80` synthetic employees, double-seeded idempotently); cross-tenant RAG verified live |
| 04 | HR security and AI privacy | **Verified** | Live HTTPS: `EMPLOYEE/MANAGER/HR/ADMIN` → `403`, `PAYROLL_SPECIALIST` → `200`, refresh reuse → `401 SECURITY_REVOKED`, prompt injection/salary refused |
| 05 | Python payroll engine and knowledge pipeline | **Verified** | Strict `Decimal` `ROUND_HALF_UP`, offline CLI, live HTTPS `/payroll/health` healthy, 8/8 pytest |
| 06 | FastAPI workforce analytics and AI model service | **Verified** | Live HTTPS `/analytics/health` healthy, role-masked payroll, 4/4 pytest, 9/9 golden evals (0 auth violations) |
| 07 | Attendance, leave and stateful agents | **Verified** | Overnight shift logic, duplicate clock dedup, `FOR UPDATE` locking verified on live PG, live HTTPS 6-checkpoint agent (`AWAITING_APPROVAL` → `200` → replay `409`) |
| 08 | Third-party integrations and MCP tools | **Verified** | Mock email/calendar/storage/bank-export adapters, idempotent `MockBankExport`, MCP tool catalog |
| 09 | Docker HRMS and AI runtime | **Verified** | 8/8 Docker Compose services healthy on isolated subnet `10.244.70.0/24`; Redis `PONG` & BullMQ worker restart recovery (`0.6s`) |
| 10 | Payroll code and prompt governance | **Partial** | `CODEOWNERS`, PR template, versioned rules/prompts, and **open real PR #1** (`chore/payroll-prompt-governance-review`); **awaiting genuine independent human reviewer approval** |
| 11 | CI/CD and AI quality gates | **Verified** | Run `50461347651` **4/4 PASSED** (PG 16, Redis 7, `npm audit`, encrypted backup/restore, Playwright E2E artifact, Docker builds) |
| 12 | Payroll, HR and AI regression testing | **Verified** | 39/39 unit/PG integration/eval checks + live HTTPS production smoke tests + 5-role Playwright E2E |
| 13 | HRMS, AI and tool API documentation | **Verified** | OpenAPI 3.1, Postman, `SECURITY_FINDINGS.md`, `GOVERNANCE_PR.md`, `DEPLOYMENT.md`, 8 real PNGs & submission PDF |
| 14 | Secure deployment and AI observability | **Partial** | Live HTTPS Render (`$0.00`) + Neon PG 16 (`sslmode=require`), `/health`, `/ready`, `/metrics`, AI kill switch, and verified encrypted backup/restore drill (`EXACT`). **Gaps:** all 3 free Redis slots exhausted (`1/1` each), no private VPC DB networking or managed multi-month PITR backups on free tier |
| 15 | HRMS and agentic incident simulation | **Verified** | 8 playbooks + live rollback, refresh reuse revocation, payroll/export replay prevention & injection refusal verified |
