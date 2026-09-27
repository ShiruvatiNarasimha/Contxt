# Operations

Environments, delivery, infrastructure, observability and the runbooks you will need on
day one of production.

## 1. Environments

| Env | Purpose | Data | Deploys |
| --- | --- | --- | --- |
| local | Development | Docker Postgres, fake LLM by default | `make dev-api`, `make dev-web` |
| preview | Per-PR web previews (Vercel) against staging API | Synthetic only | On every PR |
| staging | Production-like, full integrations with test workspaces | Synthetic + internal dogfood | On merge to `main` |
| production | Customers | Real | Manual promotion of a green staging build |

Configuration is 100% environment variables (`MUSE_*` for the API, `MUSE_API_URL` /
`NEXT_PUBLIC_*` for web). Anything environment-specific in code is a bug.

## 2. Delivery pipeline

1. PR → CI (`.github/workflows/ci.yml`): web lint/format/types/build; API ruff/mypy/tests,
   migrations apply cleanly, match models (`alembic check`) and reverse; Docker image builds.
2. Merge to `main` → build and push the API image (tag = git SHA) → run migrations on staging
   (one-off task) → deploy API and workers → smoke tests (health, readiness, one synthetic
   question end to end) → web deploys to staging.
3. Promote to production: same image SHA, migrations first, then API, then workers, then web.
4. Rollback = redeploy the previous SHA. That is only safe because of the migration rules below.

### Migration rules (zero-downtime)

- **Expand → migrate → contract.** Add nullable columns / new tables first; deploy code that
  writes both; backfill in a job; switch reads; drop old columns in a later release.
- Never rename a column in place; never add `NOT NULL` without a default on a big table in one
  step; create indexes `CONCURRENTLY` (in Alembic: `op.create_index(..., postgresql_concurrently=True)`
  inside an `autocommit_block()`).
- Every migration is reversible or explicitly marked irreversible with a reason in the file.
- Data backfills are jobs, not migrations.

## 3. Infrastructure (Terraform, `infra/`)

- AWS account per environment (staging, production) under one organization; SSO for humans,
  no long-lived IAM users.
- VPC with private subnets for ECS tasks, RDS and ElastiCache; NAT for egress; VPC endpoints
  for S3 and KMS.
- ECS Fargate services: `api` (behind an ALB, autoscaling on CPU + request count) and one
  service per worker queue group (`interactive+webhooks`, `sync`, `extraction`,
  `maintenance`), autoscaling on queue depth.
- RDS Postgres 17 (Multi-AZ in production) with pgvector; parameter group with
  `shared_preload_libraries` as needed; PITR enabled; automated snapshots 14 days.
- ElastiCache Redis (TLS, auth); S3 buckets (raw payloads, exports) with SSE-KMS, versioning,
  lifecycle rules; KMS keys per environment; Secrets Manager for app secrets.
- Web on Vercel with the API URL and secrets as environment variables; custom domain; WAF
  rules for the waitlist and auth routes.
- EU region stack (same Terraform, different workspace) when the first EU customer requires it.

## 4. Observability

- **Traces:** OpenTelemetry in web (Next.js instrumentation), API (FastAPI + SQLAlchemy +
  httpx instrumentation) and workers (job spans with job id, queue, workspace id). Trace
  context propagates web → API → job → LLM call.
- **Logs:** structured JSON (already configured), with `request_id`, `trace_id`,
  `workspace_id`, `job_id`. No content, no PII.
- **Errors:** Sentry for web and API, releases tagged with the git SHA.
- **Metrics / dashboards:**
  - API: request rate, error rate, p50/p95/p99 latency by route.
  - Answers: time to first token, total latency, abstention rate, citation coverage,
    thumbs-down rate, cost per answer.
  - Ingestion: lag per connection (now − newest ingested source timestamp), queue depth and
    age per queue, job failures by kind, provider 429s.
  - Permissions: closure rebuild duration, revocation propagation time.
  - LLM: tokens and cost per workspace per day, cache read ratio, refusal rate.

### SLOs

| SLO | Target |
| --- | --- |
| API availability (non-5xx) | 99.9% monthly |
| Answer time to first token (p95) | < 2.5 s |
| Answer completion (p95) | < 10 s |
| Webhook-backed ingestion freshness (p95) | < 5 min |
| Permission revocation effective (p95) | < 5 min |

Alerts page a human only when an SLO’s error budget burns fast; everything else goes to a
channel.

## 5. Backups and recovery

- RDS PITR (7–35 days) + daily snapshots; quarterly restore drill into a scratch environment
  with a checklist and timing (target RTO 4 h, RPO 15 min).
- Object storage versioning; raw payloads can be re-fetched from providers if lost.
- Embeddings and derived memory are rebuildable from documents — slower, but not a data-loss
  event. Keep the rebuild job working (run it monthly on staging).

## 6. Runbooks (write each before the feature ships)

- **Connector token revoked / expired:** connection → `error`, notify workspace admins with a
  reconnect link, pause its jobs, keep existing data until disconnected.
- **Backfill stuck:** check `sync_states.last_error` and provider 429s; lower concurrency for
  that workspace; resume from cursor (jobs are resumable by design).
- **LLM provider degraded:** answers fall back to “top sources” mode (retrieval + snippets, no
  synthesis); extraction queue pauses and drains later; banner in the web app.
- **Queue backlog:** scale the affected worker service; if interactive work is affected, pause
  backfill queues first.
- **Suspected data leak:** follow security.md §5; freeze the affected feature flag first.
- **Customer deletion request:** run `workspaces.purge` with dry-run counts, confirm, execute,
  send the deletion certificate.
- **Database failover:** Multi-AZ handles it; verify app reconnects (pool pre-ping), check
  job queue health afterwards.
