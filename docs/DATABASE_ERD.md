# PeopleCore Database ERD & Relational Constraints

Full schema defined in `packages/database/prisma/schema.prisma` (45+ normalized models).

```mermaid
erDiagram
  Organization ||--o{ Department : has
  Organization ||--o{ Employee : employs
  Organization ||--o{ OrganizationMembership : contains
  User ||--o{ OrganizationMembership : holds
  Role ||--o{ OrganizationMembership : assigns
  Role ||--o{ RolePermission : grants
  Permission ||--o{ RolePermission : defines
  Department ||--o{ Employee : groups
  Employee ||--o{ ReportingRelationship : reports_to
  Employee ||--o{ ShiftAssignment : assigned
  Employee ||--o{ AttendanceRecord : logs
  Employee ||--o{ LeaveBalance : holds
  Employee ||--o{ LeaveRequest : submits
  LeaveRequest ||--o{ ApprovalStep : requires
  Employee ||--o{ EmployeeCompensation : has
  PayrollPeriod ||--o{ PayrollRun : executes
  PayrollRun ||--o{ PayrollEntry : contains
  PayrollEntry ||--o{ PayrollLineItem : itemizes
  PayrollEntry ||--o| Payslip : issues
  PayrollRun ||--o| MockBankExport : exports
  KnowledgeDocument ||--o{ KnowledgeChunk : splits
  KnowledgeChunk ||--o{ EmbeddingMetadata : embeds
  AgentRun ||--o{ AgentCheckpoint : checkpoints
  AgentRun ||--o{ AgentApproval : pauses_for
```

## Key Integrity Controls
- Composite tenant unique keys `(id, organizationId)` prevent cross-tenant FK links.
- Unique `(organizationId, clientEventId)` guarantees idempotent clock events.
- Unique `(organizationId, idempotencyKey)` and `(organizationId, payrollPeriodId, ruleVersionId, inputSnapshotHash)` prevent duplicate payroll runs.
- Unique `(payrollRunId)` on `MockBankExport` prevents duplicate synthetic bank exports.
- PostgreSQL `FOR UPDATE` row locking on `LeaveBalance` prevents concurrent negative balance races.
