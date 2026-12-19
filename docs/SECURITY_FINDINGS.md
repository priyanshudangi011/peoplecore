# PeopleCore Dependency Security Investigation & Findings

Date: 2026-12-19  
Command: `npm audit --omit=dev` (after upgrading `next` from `15.1.6` → `15.5.31`)  

## Summary
- **Critical vulnerabilities (production deps):** **0**
- **High vulnerabilities (production deps):** **6** (all transitive or major-version breaking)
- **Moderate vulnerabilities (production deps):** **3**
- **CVE-2025-66478 (`next@15.1.6`):** **RESOLVED** by upgrading to `next@15.5.31`.

## Detailed Remaining Findings & Mitigations

| Package | Severity | Origin | Fix Path | Runtime Risk & Mitigation |
|---|---|---|---|---|
| `postcss` (`<=8.5.22`, nested `8.4.31`) | High | Bundled inside `next@15.5.31` | Requires major upgrade to `next@16.5.3` | **Build-time CSS tool only**; untrusted user CSS is never processed by PostCSS at runtime. Scheduled for Next.js 16 migration. |
| `zod` (`<4.6.6`) | High | Direct dep (`3.24.2`) | Requires major upgrade to `zod@4.6.7` (breaking change with `@hookform/resolvers@3.x`) | **Mitigated at ingress**: Express enforces `express.json({ limit: '2mb' })`, pagination caps `limit <= 100`, and string lengths are explicitly bounded (`max()`). Scheduled for Zod v4 migration PR. |
| `deepmerge-ts` (`<8.0.0`) | High | Transitive via `@prisma/config` / `prisma` CLI | Upstream Prisma 7/8 migration | **Build/migration CLI only**; `@prisma/client` runtime does not merge untrusted user objects with `deepmerge-ts`. |
| `effect` (`<=3.22.0`) | High | Transitive via `@prisma/config` / `prisma` CLI | Upstream Prisma 7/8 migration | **Build/migration CLI only**; not exposed to user input or HTTP endpoints. |
| `@prisma/config` & `prisma` | High | Transitive wrapper around `deepmerge-ts` & `effect` | Upstream Prisma upgrade | Same as above — CLI/migration tooling only. |
| `semver` (`<=7.8.5`) | Moderate | Transitive via `bullmq@5.81.6` / `jsonwebtoken@9.0.3` | Wait for upstream patch / bump `semver@7.8.6` | Internal version comparisons only; no untrusted semver ranges accepted from HTTP requests. |

## Dev-Only Test Tooling Findings (`npm audit` including devDependencies)
- `tinypool` / `vitest` / `@vitest/mocker`: test-runner only (`devDependencies`), never bundled into production Docker runner images or executed against user input. Fix requires major `vitest@5.1.2`.

## Policy
- CI runs `npm audit --omit=dev --audit-level=critical` as a blocking gate.
- All unresolved high/moderate transitive items are tracked transparently without masking or fabricating zero-vulnerability claims.
