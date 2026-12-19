# PeopleCore AI, RAG & Stateful Agent Architecture

## Design Principles
1. **Zero-Cost Default:** Ships with a clearly labelled deterministic mock provider so no paid API key is required for evaluation. Supports configurable OpenAI-compatible providers via `AI_PROVIDER=openai` and `OPENAI_API_KEY`.
2. **Strict Pre-Retrieval Authorization:** Knowledge chunks are filtered by `organizationId`, `allowedRoles`, and `isRevoked=false` *before* vector/lexical similarity scoring.
3. **Zero Salary/PII Leakage:** General policy embeddings never include individual salaries, identity numbers, or private documents.
4. **Kill Switch & Graceful Degradation:** Administrators can toggle `ai_kill_switch` instantaneously. Core HRMS workflows operate unaffected when AI is disabled or degraded.

## Bounded Leave Workflow Agent
```mermaid
stateDiagram-v2
  [*] --> INIT
  INIT --> RETRIEVE_POLICY
  RETRIEVE_POLICY --> CHECK_BALANCE
  CHECK_BALANCE --> ESCALATED: Invalid dates / overlap / insufficient balance
  CHECK_BALANCE --> VALIDATE_DATES
  VALIDATE_DATES --> DRAFT_READY
  DRAFT_READY --> AWAITING_HUMAN_APPROVAL
  AWAITING_HUMAN_APPROVAL --> SUBMITTED: Explicit user approval + DB revalidation
  AWAITING_HUMAN_APPROVAL --> REJECTED: User rejects
```
Every state transition is persisted as an `AgentCheckpoint` in PostgreSQL.

## Forbidden Autonomous Actions
The agent can **never** autonomously execute or approve payroll, modify salaries, terminate employees, change RBAC permissions, approve its own requests, or export bank instructions.
