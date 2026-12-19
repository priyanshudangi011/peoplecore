# PeopleCore Live Deployment & Infrastructure Summary

Updated: 2026-12-19  
Student: Priyanshu Dangi  
Repository: `https://github.com/priyanshudangi011/peoplecore`  
Total Monthly Cost: **\$0.00 (Free Tier Only)**  

> **Isolation Confirmation:** Zero existing services or databases belonging to WorkSphere, MediCore, MarketSphere, EduSphere, or ClientSphere were modified, redeployed, reused, or deleted.

## Live HTTPS Production URLs (Render Free Tier — Singapore)
| Service | Render ID | Plan | Live HTTPS URL | Health Check |
|---|---|---|---|---|
| **Frontend (`peoplecore-web`)** | `srv-dcj4e3ou01pc73b71eh0` | Free (\$0) | https://peoplecore-web-sm17.onrender.com | `HTTP 200` |
| **Express API (`peoplecore-api`)** | `srv-dcj4e3ou01pc73b71efg` | Free (\$0) | https://peoplecore-api-pja8.onrender.com | `/ready` → `{"status":"ready","database":"connected"}` |
| **Unified Python (`peoplecore-python-unified`)** | `srv-dcj4e3ou01pc73b71ehg` | Free (\$0) | https://peoplecore-python-unified.onrender.com | `/health`, `/payroll/health`, `/analytics/health` → `ok` |

- Blueprint ID: `exs-dcj4d96c6qcc73a9dgng` (`render.yaml`, commit `4e655fd`).
- Service-to-service secrets (`INTERNAL_SERVICE_TOKEN`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`) are auto-generated and masked by Render.

## Independent PostgreSQL Database (Neon Free Tier)
- Project: **`peoplecore`** (ID: `misty-fire-18248648`)
- Branch: `production` (`br-plain-sea-bixcb9d1`, expires: Never)
- Region: `AWS Asia Pacific 1 (Singapore)` (`ap-southeast-1`)
- Engine: **PostgreSQL 16**
- Encryption in transit: **`sslmode=require&channel_binding=require`** (direct URL for `prisma migrate deploy` & advisory locks)
- Versioned migration `20261219000000_init` applied cleanly; idempotent seed executed across initial deploy & redeploy (`2 orgs, 8 departments, 80 synthetic employees`).

## Redis Free-Tier Quota Status (Honestly Reported Blocker)
All three checked free-tier Redis accounts on the user's current logins are exhausted (`1/1` each):
- **Render Key Value (Valkey 8.1.10):** `1/1` occupied by `priyanshudangi-worksphere-1-redis` (WorkSphere — untouched)
- **Upstash Redis:** `1/1` occupied by `edusphere-redis` (EduSphere — untouched)
- **Redis Cloud (Free 30 MB):** `1/1` occupied by `clientsphere-redis` (ClientSphere — untouched; TLS encryption in transit also requires paid Essentials `$5/mo`)

**Architecture Mitigation:** `REDIS_URL` is cleanly omitted in Render production rather than downgrading to plaintext Redis or sharing another project's instance. PostgreSQL (`OutboxEvent`, `JobExecution`, `IdempotencyKey`, and `pg_advisory_xact_lock`) remains the durable transactional authority. Redis + BullMQ scheduled worker is verified live inside local Docker Compose (`:6380`) and GitHub Actions CI.

## Free-Tier Limitations (Why Assessment 14 Remains Partial)
1. **No independent cloud TLS Redis instance** until a free TLS Redis quota slot opens (e.g., separate account or approved free host).
2. **No private VPC-only database networking** on Neon/Render Free tiers (TLS-encrypted public endpoint with `sslmode=require` used instead).
3. **No multi-month managed automated off-site encrypted PITR backups** on free tiers (local AES-256-CBC encrypted backup & isolated restore drill `BACKUP_RESTORE_MATCH=EXACT` verified in Docker & CI).
4. **Render Free cold starts:** Web services spin down after inactivity (~15 min) and wake on first HTTPS request.
5. **Render Public Git Repo mode:** Auto-deploy on push / PR previews are inactive until the Render GitHub App is granted access to `priyanshudangi011/peoplecore`.

## Safe Evaluator Demo Access
- **Limited Employee Demo Account:** `demo@peoplecore.demo` (password configurable via `SEED_DEMO_PASSWORD`; dev/synthetic demo default documented only for evaluator access — no privileged passwords embedded in frontend code).
- Privileged HR / Payroll / Manager / Admin accounts use distinct credentials and are strictly segregated server-side.
