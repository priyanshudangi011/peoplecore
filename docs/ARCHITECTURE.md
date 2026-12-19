# PeopleCore Architecture

## System Architecture Diagram

```mermaid
flowchart LR
  Web["Next.js Web App<br/>(5 Role Workspaces)"] -->|HTTPS / Bearer + HttpOnly Cookies| API["Express API (/api/v1)<br/>Primary Business Authority"]
  API -->|Prisma ACID Transactions| PG[("PostgreSQL 16<br/>System of Record")]
  API -->|Queues / Outbox| Redis[("Redis 7")]
  Worker["BullMQ Worker"] --> Redis
  Worker --> PG
  API -->|X-Service-Token| Payroll["FastAPI Payroll Engine<br/>(Decimal / ROUND_HALF_UP)"]
  API -->|X-Service-Token| AI["FastAPI Analytics & AI Service<br/>(RAG + Bounded Agent)"]
```

## Authoritative Boundaries
- **Express API** is the sole business authority and validator.
- **PostgreSQL** is the authoritative system of record.
- **Python microservices** are stateless compute/retrieval services authenticated via `X-Service-Token`. They never directly modify employee or payroll records.

## Mandatory Payroll Capstone Sequence

```mermaid
sequenceDiagram
  actor PS as Payroll Specialist
  participant API as Express API
  participant DB as PostgreSQL
  participant PY as Python Payroll Engine

  PS->>API: POST /api/v1/payroll/runs/execute (idempotencyKey)
  API->>DB: Lookup idempotencyKey
  alt Already executed
    DB-->>API: Existing PayrollRun
    API-->>PS: 200 OK (idempotentReplay=true)
  else New run
    API->>DB: Read active compensations + OT + LOP snapshot
    API->>PY: POST /api/v1/calculate
    PY-->>API: Deterministic Decimal totals + SHA-256 hash
    API->>API: Validate reconciliation with BigInt minor units
    API->>DB: BEGIN + pg_advisory_xact_lock + INSERT Run/Entries/LineItems + COMMIT
    API-->>PS: 201 Created (CALCULATED)
  end
```
