# Governance Review Request — Payroll Rules & AI Prompt Policy

## Purpose
This pull request establishes an independent peer-review checkpoint for PeopleCore's **educational payroll calculation rules**, **AI system prompts**, **dependency security posture**, and **safe AI Markdown rendering** (`Assessment 10`).

## Scope of Review
1. **Deterministic Payroll Engine (`services/payroll-engine/engine.py`, `EDU-RULE-2026-V1`):**
   - Confirm `Decimal` (`ROUND_HALF_UP`) math and rejection of raw floats.
   - Confirm educational disclaimer (non-statutory).
2. **AI Prompts & Safety Guardrails (`services/workforce-analytics/rag.py`, `evals/golden_evals.py`):**
   - Confirm strict tenant + role + revocation filtering prior to similarity scoring.
   - Confirm zero critical authorization violations (`9/9` golden evals pass).
3. **Frontend Security & Polish (`apps/web/src/components/SafeMarkdown.tsx`):**
   - Confirm pure React JSX rendering with zero `dangerouslySetInnerHTML`.
4. **Dependency Security Findings (`docs/SECURITY_FINDINGS.md`):**
   - Confirm `next@15.5.31` patched CVE-2025-66478 and review documented transitive high/moderate items (`postcss`, `zod`, `deepmerge-ts`, `effect`, `semver`).

## Reviewer Checklist (Do NOT Self-Approve)
- [ ] Independent reviewer assigned
- [ ] Payroll formulas & rounding rules verified
- [ ] AI prompt boundaries & refusal rules verified
- [ ] Transitive dependency findings risk-accepted or scheduled for upgrade
- [ ] Approval recorded genuinely by reviewer (never fabricated)
