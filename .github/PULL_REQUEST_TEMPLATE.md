## Summary
Describe the change, assessment ID(s), and impact.

## Payroll, Migration & AI Governance Checklist
- [ ] No floating-point arithmetic introduced for monetary values (`Decimal` / `BigInt` minor units only)
- [ ] Payroll rule version bumped if calculation formulas changed
- [ ] Database migrations are backward-compatible and non-destructive
- [ ] RBAC & salary visibility segregation preserved (`ADMIN` and `MANAGER` remain restricted)
- [ ] AI prompts versioned and golden evaluation harness passes with zero critical auth violations
- [ ] No real PII, salaries, passwords, or secrets committed

## Test Evidence
Paste actual test counts (Vitest, pytest, AI evals, Playwright).
