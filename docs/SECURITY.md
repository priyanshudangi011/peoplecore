# PeopleCore Security & Privacy Architecture

## Authentication & Session Security
- Short-lived HS256 JWT access tokens (`15m`).
- Opaque rotating refresh tokens stored solely as SHA-256 hashes in PostgreSQL.
- **Reuse Detection:** Presenting an already-rotated or revoked refresh token immediately revokes the entire token family and session.
- HttpOnly, SameSite=Lax cookies (`Secure` in production).
- Brute-force lockout after repeated failed attempts + `express-rate-limit`.
- **Offboarding Revocation:** Setting an employee to `TERMINATED` atomically revokes all active sessions and refresh tokens.

## Strict Role Segregation Matrix
| Capability | Employee | Manager | HR Officer | Payroll Specialist | Admin |
|---|---|---|---|---|---|
| Own profile / attendance / leave / payslip | Yes | Yes | Yes | Yes | Self |
| Direct-report leave & attendance approvals | No | Yes | Yes | No | No |
| Employee lifecycle & checklists | No | Read team | Yes | Read dir | Read dir |
| Organization compensation & payroll runs | No | **No** | **No** | **Yes** | **No** |
| Audit logs, feature flags, prompts, AI kill switch | No | No | No | No | **Yes** |

## Logging Redaction
`apps/api/src/lib/logger.ts` automatically redacts passwords, tokens, authorization headers, cookies, `baseSalaryMonthly`, `grossPay`, and `netPay` from structured JSON logs.
