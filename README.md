# PeopleCore — Employee Lifecycle, Attendance, Leave & Payroll Platform

**Student:** Priyanshu Dangi  
**Assessment:** Orion LMS Technical Assessment — Project 07  
**Repository:** `priyanshudangi011/peoplecore`  

> **Disclaimer:** PeopleCore uses 100% synthetic employee, attendance, leave, and educational payroll data exclusively. Educational payroll rules (`EDU-RULE-2026-V1`) are non-statutory and must never be used for real tax, banking, or labor-law compliance.

## Architecture Summary

PeopleCore is a TypeScript + Python monorepo engineered with strict separation of responsibilities:

| Layer | Path | Technology |
|---|---|---|
| Frontend | `apps/web` | Next.js 15 App Router, React 19, TypeScript, Tailwind CSS, TanStack Query, React Hook Form, Zod, Recharts |
| Primary API & Authority | `apps/api` | Node.js 22, Express, TypeScript, REST `/api/v1`, JWT + Rotating Refresh Tokens, BullMQ Worker |
| Shared Contracts | `packages/shared` | Shared Zod schemas, RBAC matrix, DTOs, exact `BigInt` minor-unit money helpers |
| Relational Data Layer | `packages/database` | PostgreSQL 16, Prisma ORM, normalized multi-tenant schema, idempotent synthetic seed |
| Payroll Engine | `services/payroll-engine` | Python 3.11, FastAPI, Pydantic v2, strict `Decimal` (`ROUND_HALF_UP`), offline CLI, pytest |
| Analytics & AI Service | `services/workforce-analytics` | Python 3.11, FastAPI, workforce analytics, authorized RAG, provider-agnostic AI, bounded HR agent, golden evals |

## Five Role-Segregated Workspaces
1. **Employee** — Personal dashboard, clock in/out, attendance history, leave balances & requests, personal payslips, performance goals, AI policy assistant & leave workflow agent.
2. **Manager** — Direct-report approvals (leave & attendance corrections), team attendance, reviews. **Zero organization-wide salary visibility.**
3. **HR Officer** — Employee directory, reporting hierarchy, onboarding & offboarding checklists, shifts, holidays, performance cycles.
4. **Payroll Specialist** — Compensation records, salary components, payroll periods, deterministic payroll capstone execution, approval pipeline, finalized payslips, idempotent mock bank export.
5. **Administrator** — Audit logs, background jobs, mock integrations, prompt versions, feature flags, and emergency **AI kill switch**. **Does NOT automatically receive salary access.**

## Quick Start (Docker Compose)
```bash
cp .env.example .env
docker compose up --build -d
```
- Frontend: `http://localhost:3000`
- Express API: `http://localhost:4000` (`/health`, `/ready`, `/metrics`)
- Python Payroll Engine: `http://localhost:8001/health`
- Python Workforce Analytics & AI: `http://localhost:8002/health`

## Local Verification Commands
```bash
npm install
npm run db:generate
npm run build
npm run typecheck
npm test

# Python services
cd services/payroll-engine && pytest -v
cd services/workforce-analytics && pytest -v && PYTHONPATH=. python evals/golden_evals.py
```

## Documentation Index
- [ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [DATABASE_ERD.md](docs/DATABASE_ERD.md)
- [PAYROLL_ENGINE.md](docs/PAYROLL_ENGINE.md)
- [ATTENDANCE_LEAVE_ENGINE.md](docs/ATTENDANCE_LEAVE_ENGINE.md)
- [AI_ARCHITECTURE.md](docs/AI_ARCHITECTURE.md)
- [SECURITY.md](docs/SECURITY.md)
- [BACKUP_RESTORE.md](docs/BACKUP_RESTORE.md)
- [INCIDENT_REPORTS.md](docs/INCIDENT_REPORTS.md)
- [VIVA_PREPARATION.md](docs/VIVA_PREPARATION.md)
- [OpenAPI Spec](docs/openapi.yaml) · [Postman Collection](docs/postman_collection.json)
