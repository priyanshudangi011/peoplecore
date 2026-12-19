# PeopleCore Cloud Deployment Guide (Free-Tier & Isolated)

> **Isolation Rule:** Never reuse WorkSphere, MediCore, MarketSphere, EduSphere, or ClientSphere databases, Redis instances, credentials, or hosting quotas.

## Target Architecture (Independent Free-Tier Services)
1. **Frontend (`apps/web`)**: Vercel or Render Web Service (`NEXT_PUBLIC_API_URL=https://<api-host>`).
2. **Express API (`apps/api`)**: Render Web Service (`PORT=4000`, `NODE_ENV=production`, HTTPS TLS required).
3. **Python Services**: Deploy `services/payroll-engine` and `services/workforce-analytics` independently (or co-deployed cleanly if free-tier service quotas cap concurrent web services).
4. **PostgreSQL 16**: Independent Neon / Render / Supabase free-tier database with `sslmode=require`.
5. **Redis 7**: Independent Upstash Redis instance with `rediss://` TLS.

## Required Production Secrets
Generate strong distinct values before deploying:
- `JWT_ACCESS_SECRET` (32+ bytes random)
- `JWT_REFRESH_SECRET` (32+ bytes random)
- `INTERNAL_SERVICE_TOKEN` (32+ bytes random shared between Express and Python services)
- `SEED_DEMO_PASSWORD` / `SEED_PRIVILEGED_PASSWORD` (distinct passwords — never commit!)

## Post-Deploy Verification Checklist
- Run `npm run db:migrate && npm run db:seed` (idempotent; never resets existing passwords or payroll runs).
- Probe `/health`, `/ready`, and `/metrics` on Express API.
- Probe `/health` on Python Payroll Engine & Workforce Analytics services.
- Verify login, rotating refresh token, 5-role salary visibility boundaries, attendance clock event, leave submission, payroll capstone replay, AI assistant refusal on unauthorized salary query, and AI kill switch.

## Free-Tier Limitations (Assessment 14)
Free-tier cloud Postgres providers typically do not include private VPC-only networking, customer-managed KMS encryption keys, or multi-month automated encrypted off-site PITR backups. These gaps must be documented clearly to evaluators.
