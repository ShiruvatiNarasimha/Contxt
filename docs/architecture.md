# Architecture

How Luno is put together, and why. Read this before building any milestone in
[PLAN.md](./PLAN.md). The LLM layer has its own document: [llm.md](./llm.md).

## 1. Principles

These decide arguments. If a design violates one, it needs a written reason.

1. **Permissions are enforced inside retrieval, never after it.** No code path may fetch
   content and filter it later. Every query takes a principal set.
2. **Derived data is only as visible as the least visible thing it came from.** Summaries,
   facts and timelines inherit the _intersection_ of their sources’ audiences.
3. **The model proposes; the executor performs.** Nothing with a side effect runs inside
   the LLM loop. Side effects are rows in `actions`, approved by a person or an explicit
   policy, executed by deterministic code with an idempotency key.
4. **Retrieved content is data, never instructions.** Emails, messages and docs can be
   written by anyone, including attackers.
5. **Postgres until it hurts.** One stateful system (Postgres + pgvector + full-text +
   job queue) for as long as it holds. Redis only for rate limits and caches.
6. **Every job is idempotent and resumable.** At-least-once delivery everywhere; exactly-once
   effects come from unique keys, not from hoping.
7. **Answers cite or abstain.** An answer that can’t point at sources says so.
8. **Tenants are isolated twice:** in application queries and by Postgres row-level security.
9. **Boring interfaces between layers:** connectors produce normalized documents; ingestion
   produces chunks, entities and facts; retrieval consumes them. Each layer is testable alone.
10. **Measure before optimizing.** Latency, cost and quality are metrics with dashboards,
    not opinions.

## 2. System overview

```mermaid
flowchart LR
  subgraph Surfaces
    WEB[Web app<br/>Next.js]
    SLK[Slack app]
    EML[Email in/out]
    SMS[SMS / WhatsApp]
    MCP[MCP clients<br/>Claude, Cursor…]
  end

  subgraph API[FastAPI · apps/api]
    GW[HTTP API<br/>auth · RLS · rate limits]
    ASK[Answer engine]
    AGT[Agent + policies]
    HOOK[Webhook receivers]
  end

  subgraph Workers[Workers · Procrastinate]
    SYNC[Connector sync]
    ING[Ingest: normalize → chunk → embed]
    MEM[Memory: entities · facts · conflicts]
    EXE[Action executor]
    PRO[Proactive engine]
  end

  PG[(Postgres 17<br/>pgvector · FTS · queue · RLS)]
  RDS[(Redis<br/>rate limits · cache)]
  S3[(Object storage<br/>raw payloads, files)]
  KMS[[KMS<br/>token encryption]]
  LLM[[Claude API]]
  EMB[[Embeddings + rerank API]]
  SRC[[Slack · Google · Notion · Linear · GitHub · HubSpot…]]

  WEB -->|BFF: server actions, SSE proxy| GW
  SLK --> HOOK
  EML --> HOOK
  SMS --> HOOK
  MCP --> GW
  GW --> ASK --> PG
  ASK --> LLM
  ASK --> EMB
  AGT --> PG
  HOOK --> PG
  SYNC --> SRC
  SYNC --> PG
  ING --> EMB
  ING --> PG
  ING --> S3
  MEM --> LLM
  MEM --> PG
  EXE --> SRC
  EXE --> KMS
  PRO --> PG
  PRO --> SLK
  GW --> RDS
```

| Component | Runs as | Responsibility |
| --- | --- | --- |
| `apps/web` | Vercel (or container) | Marketing site, product UI. Backend-for-frontend: the browser only talks to Next.js; Next.js calls the API server-side with the user’s token. |
| `apps/api` — HTTP | `uvicorn --factory muse_api.main:create_app` | Auth, REST + SSE, webhooks, MCP endpoint. Stateless; scale horizontally. |
| `apps/api` — worker | `procrastinate worker` (same image) | Sync, ingestion, extraction, action execution, proactive jobs. Scale per queue. |
| Postgres 17 | Managed (RDS / Neon) | System of record, vectors (pgvector HNSW), full-text (`tsvector`), job queue (Procrastinate), RLS. |
| Redis | Managed | Rate limiting, short-lived caches (principal sets, provider rate-limit state). Never the source of truth. |
| Object storage | S3 / R2 | Raw source payloads (for re-processing without re-fetching), attachments, exports. Encrypted per workspace prefix. |
| KMS | AWS KMS | Envelope encryption of OAuth tokens and other secrets. |

## 3. The four flows that matter

### 3.1 Asking a question

```mermaid
sequenceDiagram
  participant U as User (Slack thread)
  participant S as Slack adapter
  participant A as Answer engine
  participant R as Retrieval
  participant P as Postgres
  participant C as Claude
  U->>S: "@Luno why did Atlas slip?"
  S->>S: verify signature, dedupe event_id, ack < 3s
  S->>A: ask(question, asker, audience = channel members)
  A->>P: principal set for each audience member (cached)
  A->>R: plan queries (rewrite, entities, time scope)
  R->>P: hybrid search WHERE acl && allowed_principals
  R->>R: fuse (RRF) + rerank + dedupe + budget tokens
  A->>C: system (cached) + sources as citable documents + question
  C-->>A: streamed answer with citations
  A->>P: store answer, citations, retrieval trace, usage
  A-->>S: post reply in thread (+ source links)
```

### 3.2 Ingesting a change

1. Provider webhook (or poll), signature verified → `inbound_events` row keyed by provider
   event id (dedupe) → 200 at once.
2. A job per event (`slack.event`) re-reads the full object via API — an event is a hint,
   never the truth — and upserts a normalized `documents` row (content hash decides if
   anything changed). It runs under the stream's sync lock; when the source can't be
   re-read (paused, rate limited, token broken) only what the event removes is applied.
   Payloads are dropped once handled.
3. If changed: `ingest.chunk_and_embed` → `chunks` with ACL copied from the document.
4. If the document is “settled” (e.g. a Slack thread quiet for 30 min) and passes triage:
   `memory.extract` → entities, mentions, facts, commitments, conflicts.
5. ACL changes (member added/removed, sharing changed) take a separate fast path:
   `acl.refresh` updates `principal_members` / document ACLs — no re-embedding.

### 3.3 Taking an action

1. The agent calls a _propose_ tool (e.g. `propose_email_reply`) → `actions` row with
   `status = proposed`, a rendered preview, an idempotency key.
2. The surface shows the preview with Approve / Edit / Discard.
3. Approval (or a matching auto-approve policy) → `status = approved` → job `actions.execute`.
4. The executor loads credentials from KMS-encrypted storage, performs the call with the
   idempotency key, records the result, writes `audit_log`.

### 3.4 Morning brief

Periodic job per timezone bucket → candidate nudges from triggers → scoring → per-person
budget and quiet hours → one digest message → feedback updates future scores.

## 4. Repository layout (target)

```
apps/
  web/                         Next.js 16 app
    src/app/(marketing)/       landing page (done)
    src/app/(app)/[workspace]/ product: ask, search, entities, actions, settings
    src/components/ui/         shadcn/ui (vendored)
    src/components/marketing/  landing sections
    src/components/app/        product components
    src/lib/api/               typed API client (generated from OpenAPI)
  api/
    src/muse_api/
      main.py config.py log.py db.py ids.py errors.py middleware.py deps.py   (done)
      auth/          JWT verification, current user/workspace, roles
      tenancy/       RLS session variables, workspace resolution
      models/        SQLAlchemy models (one module per aggregate)
      schemas/       Pydantic request/response models
      routers/       HTTP endpoints (thin)
      services/      business logic, owns transactions
      connectors/    base.py (protocol), registry.py, slack/, google/, notion/, linear/, github/, hubspot/
      ingestion/     normalize.py, chunking.py, embeddings.py, pipeline.py
      retrieval/     planner.py, hybrid.py, rerank.py, acl.py, context.py
      memory/        entities.py, resolution.py, facts.py, conflicts.py, timelines.py, verified.py
      llm/           client.py, routing.py, prompts/ (versioned .md), usage.py, fake.py
      agent/         tools.py, runner.py
      actions/       policies.py, executor.py, handlers/<provider>.py
      surfaces/      slack/, email/, sms/, mcp/
      proactive/     triggers.py, scoring.py, delivery.py
      security/      crypto.py (envelope encryption), ratelimit.py, injection.py
      worker.py      Procrastinate app; imports jobs/
      jobs/          sync.py, ingest.py, memory.py, actions.py, proactive.py, maintenance.py
    migrations/  tests/  evals/
packages/
  api-client/        (optional) generated TS client shared by web and extension
docs/                this folder
```

## 5. Decisions

| Decision | Choice | Why | Revisit when |
| --- | --- | --- | --- |
| Repo | Monorepo: pnpm workspace + uv project | One PR can change API and UI together; CI in one place | Team > ~25 engineers |
| Web | Next.js 16 App Router, RSC, Server Actions, Tailwind v4, shadcn/ui (Radix) | Server-first rendering, BFF for free, mature component primitives | — |
| API | FastAPI, Pydantic v2, SQLAlchemy 2.1 async, psycopg 3 | Async I/O for connector/LLM-heavy work; typed end to end; OpenAPI → TS client | — |
| Database | Postgres 17 + pgvector (HNSW) + FTS | Permissions, metadata and vectors filtered in one query, transactionally | A tenant > ~50M chunks or p95 vector search > 300 ms: partition by workspace, then consider a dedicated vector store |
| Jobs | Procrastinate (Postgres-backed, async) | No extra infra; `lock` (one sync per connection) and `queueing_lock` (no duplicate jobs) match the domain | > ~500 jobs/s sustained: move hot queues to a dedicated broker |
| Auth | WorkOS AuthKit (orgs, SSO/SAML, SCIM, MCP OAuth) | Enterprise features are table stakes for this buyer; don’t build auth | Pricing or data-residency constraints |
| Sessions (2026-09-28, M1) | The **API** exchanges the WorkOS code (it holds the keys) and issues its own opaque session token (`luno_st_…`, SHA-256 at rest, sliding 30-day expiry capped at 90). The web keeps it in a sealed httpOnly cookie. | One verification path for dev and WorkOS mode (tests exercise production code); instant revocation at sign-out or removal; no JWKS or token-refresh races in the Next.js proxy; WorkOS access tokens carry no email, so the API would have to call WorkOS anyway | MCP OAuth (M10) may accept WorkOS-issued tokens alongside |
| LLM | Claude API, `claude-opus-5` by default (see llm.md) | Strongest reasoning and tool use; citations; prompt caching | Evals show a cheaper model holds quality for a route |
| Embeddings + rerank | Behind an `Embedder` / `Reranker` interface; start with a hosted model (e.g. Voyage) | Swap without touching retrieval; store `embedding_model` per chunk so re-embedding is a migration, not a rewrite | Quality or cost evals |
| Hosting | Web on Vercel; API, workers, Postgres, Redis, S3, KMS on AWS (Terraform) | Enterprise buyers ask for AWS, KMS, VPC, US/EU residency; moving data stores later is the most expensive migration there is | — |
| Observability | OpenTelemetry → one backend (Grafana Cloud / Honeycomb / Datadog); Sentry for errors | Traces across web → API → worker → LLM are the only way to debug an answer | — |

## 6. Data model

All tables: `id uuid` (UUIDv7, `muse_api.ids.uuid7`), `workspace_id uuid not null` (except
global tables), `created_at` / `updated_at timestamptz`. Constraint names follow the naming
convention in `models/base.py`. Enums are Postgres enums via SQLAlchemy `Enum(..., native_enum=True)`.

### 6.1 Tenancy and identity

```sql
workspaces (id, slug citext unique, name, region text check (region in ('us','eu')),
            workos_organization_id text unique, plan text, deleted_at)
users      (id, workos_user_id text unique, email citext unique, name, avatar_url)   -- global
memberships (workspace_id, user_id, role enum('owner','admin','member'), status enum('active','invited','removed'),
             primary key (workspace_id, user_id))
identities (id, workspace_id, provider text, external_id text, user_id null references users,
            email citext, display_name, is_bot bool, raw jsonb,
            unique (workspace_id, provider, external_id))
-- A person in a source system. user_id is null for people who never sign in to Luno
-- (customers, ex-employees). Resolution to a Luno user is by verified email.
```

### 6.2 Connections, secrets, sync state

```sql
connections (id, workspace_id, provider, status enum('active','paused','error','revoked'),
             scopes text[], installed_by uuid, secret_id uuid references secrets,
             settings jsonb, last_synced_at, last_error text)
secrets     (id, workspace_id, ciphertext bytea, encrypted_dek bytea, kms_key_id text, rotated_at)
sync_states (connection_id, stream text, cursor jsonb, backfill_done bool, last_run_at, last_error,
             primary key (connection_id, stream))
-- stream examples: 'slack:channel:C0123', 'gmail:history', 'drive:changes', 'linear:issues'
inbound_events (provider, event_id, workspace_id, received_at, processed_at,
                primary key (provider, event_id))   -- webhook dedupe
exclusions  (id, workspace_id, connection_id, kind enum('channel','folder','label','person','domain'),
             external_id, created_by)
```

### 6.3 Access control

```sql
principals (id, workspace_id, kind enum('identity','group','channel','domain','workspace'),
            provider, external_id, display_name,
            unique (workspace_id, provider, kind, external_id))
principal_members (group_id references principals, member_id references principals,
                   primary key (group_id, member_id))
user_principals (workspace_id, user_id, principal_id, primary key (workspace_id, user_id, principal_id))
-- Materialized closure: every principal a Luno user "is", including groups transitively.
-- Rebuilt for affected users whenever principal_members changes (job acl.rebuild_closure).
```

### 6.4 Content

```sql
documents (id, workspace_id, connection_id, provider, external_id, kind enum(
             'message_thread','email_thread','doc','page','ticket','pull_request',
             'meeting','calendar_event','file','crm_record'),
           title, url, author_identity_id, source_created_at, source_updated_at,
           content_hash bytea, raw_object_key text, acl uuid[] not null,  -- principal ids
           metadata jsonb, deleted_at,
           unique (workspace_id, provider, external_id))
chunks (id, workspace_id, document_id, ordinal int, text, token_count int,
        embedding vector(1024), embedding_model text,
        tsv tsvector generated always as (to_tsvector('simple', text)) stored,
        acl uuid[] not null,             -- copied from document; denormalized for filtering
        occurred_at timestamptz,         -- when the content happened (message time, doc edit)
        metadata jsonb)
-- indexes: hnsw (embedding vector_cosine_ops); gin (tsv); gin (acl); btree (workspace_id, occurred_at desc)
```

`acl` arrays hold **principal ids**. A user may see a chunk iff
`chunk.acl && user_principal_ids` (array overlap, GIN-indexed).

### 6.5 Memory

```sql
entities (id, workspace_id, kind enum('person','project','customer','team','product','topic','decision'),
          name, canonical_key text, attributes jsonb, identity_id null,   -- for people
          unique (workspace_id, kind, canonical_key))
entity_aliases (entity_id, alias citext, source text, primary key (entity_id, alias))
mentions (id, workspace_id, entity_id, chunk_id, confidence real)
facts (id, workspace_id, subject_id references entities, predicate text,
       object_value jsonb, object_entity_id null references entities,
       valid_from timestamptz, valid_to timestamptz null,   -- when it was true in the world
       asserted_at timestamptz,                              -- when the source said it
       source_chunk_ids uuid[] not null, acl uuid[] not null, -- intersection of sources' audiences
       confidence real, status enum('active','superseded','disputed','retracted'),
       superseded_by uuid null)
conflicts (id, workspace_id, fact_a, fact_b, detected_at,
           resolution enum('open','a_current','b_current','both_valid','dismissed'),
           resolved_by uuid null, owner_nudged_at null)
verified_answers (id, workspace_id, question text, answer text, owner_user_id, acl uuid[],
                  source_chunk_ids uuid[], verified_at, expires_at, embedding vector(1024))
commitments (id, workspace_id, owner_identity_id, counterparty_identity_id, text, due_at,
             source_chunk_id, acl uuid[], status enum('open','done','overdue','dismissed'))
```

`facts.acl` is the **intersection** of the ACLs of `source_chunk_ids`
(principle 2). Timelines and entity summaries are computed at query time from facts the
asker can see — never stored as one shared blob.

### 6.6 Conversations, answers, actions, nudges, governance

```sql
conversations (id, workspace_id, surface enum('web','slack','email','sms','mcp','api'),
               external_ref text, created_by uuid)
messages (id, conversation_id, role enum('user','assistant','note'), author_user_id, content jsonb)
answers (id, message_id, model, prompt_version, trace_id, latency_ms, input_tokens,
         output_tokens, cache_read_tokens, cost_micros bigint, abstained bool,
         feedback enum('up','down') null, feedback_note)
citations (answer_id, ordinal, chunk_id, document_id, cited_text, primary key (answer_id, ordinal))
retrieval_traces (id, workspace_id, query, plan jsonb, candidates jsonb, selected uuid[],
                  principal_hash text, created_at)            -- kept 30 days
actions (id, workspace_id, conversation_id, requested_by, kind text, payload jsonb, preview jsonb,
         status enum('proposed','approved','rejected','executing','succeeded','failed','expired'),
         approver_id, approved_at, executed_at, idempotency_key text unique, result jsonb, error,
         expires_at)
action_policies (workspace_id, kind, mode enum('off','propose','auto_internal','auto'),
                 constraints jsonb, primary key (workspace_id, kind))
nudges (id, workspace_id, user_id, kind, score real, payload jsonb, dedupe_key text,
        status enum('candidate','sent','suppressed','dismissed','acted','expired'),
        sent_at, feedback, unique (workspace_id, user_id, dedupe_key))
user_preferences (workspace_id, user_id, timezone, quiet_hours jsonb, daily_nudge_budget int,
                  digest_time time, channels jsonb, primary key (workspace_id, user_id))
audit_log (id, workspace_id, actor_type, actor_id, action, target_type, target_id,
           metadata jsonb, ip inet, created_at)       -- append-only: app role has INSERT only
usage_events (id, workspace_id, kind, quantity, cost_micros, created_at)   -- metering
```

## 7. Tenancy and row-level security

- Every request resolves a workspace (from the URL slug, **checked against the caller’s
  membership** — the slug alone grants nothing) and runs each transaction with
  `app.workspace_id`, `app.user_id` and, for verified addresses, `app.user_email` set via
  `set_config(…, true)`. A SQLAlchemy `after_begin` hook applies the session’s binding
  (`muse_api.tenancy.bind`) to every transaction, so services can’t forget it.
- Every tenant table has
  `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` and a policy
  `USING (workspace_id = current_setting('app.workspace_id')::uuid)`.
- The application connects as `muse_app`, which does **not** own the tables (owners bypass
  RLS): either by logging in as it, or with `MUSE_DB_RUNTIME_ROLE=muse_app` (`SET ROLE` on
  every new connection). Migrations run as the owner and create `muse_app` idempotently.
- `memberships` and `workspaces` are also readable by their own user (`app.user_id`), so a
  person can list their workspaces before one is bound; `invitations` are readable by the
  invited, verified address (`app.user_email`), whose update rights are limited by column
  grants to the lifecycle columns.
- Workers set the same variable per job (every job payload carries `workspace_id`).
- Cross-tenant maintenance jobs use a separate role with `BYPASSRLS`, audited.
- Tests assert isolation: a session for workspace A reading workspace B’s rows gets zero rows.

## 8. Permission model

### 8.1 Mirroring source ACLs

Each connector maps its sharing model onto principals:

| Source | Principals on a document |
| --- | --- |
| Slack public channel | `channel:C123` (members synced) — plus `workspace` principal if the workspace setting treats public channels as open to all members |
| Slack private channel / DM / MPIM | `channel:C123` with exact membership |
| Gmail thread | the mailbox owner’s identity only (email is personal unless explicitly shared) |
| Google Drive file | each user/group/domain grant; “anyone in domain” → `domain:example.com`; “anyone with link” → treat as **not** shared (don’t widen) |
| Notion page | page permissions (inherit from parent when not overridden) |
| Linear / Jira | team or project membership; private issues → explicit list |
| GitHub | repo access (team/collaborator); public repo → `workspace` |
| HubSpot / CRM | object owner + team visibility per CRM settings |

When a source can’t tell you the ACL precisely, **narrow, never widen.**

### 8.2 At query time

```text
allowed(user)       = user_principals(user)                         -- one indexed lookup, cached 60 s
visible(chunk, u)   = chunk.acl && allowed(u)
audience(context)   = the set of people who will see the answer
                      (web / DM: [asker]; channel: current members; email thread: Luno users on it)
permitted(chunk)    = for every member m of audience: visible(chunk, m)
```

- Single-user contexts use `acl && :principals` directly in SQL.
- Group contexts: retrieve with the asker’s principals, then keep only candidates visible to
  every audience member (a second SQL predicate using each member’s cached principal set).
  Large public channels effectively limit answers to content every member can open — that
  is the correct behaviour, and the answer should say so when it matters
  (“I can’t share details from private channels here”).
- The answer itself never mentions content excluded by permissions — not titles, not counts.

### 8.3 Derived data

| Artefact | Visibility |
| --- | --- |
| Chunk | document ACL |
| Fact | intersection of its sources’ ACLs |
| Timeline / entity page | built per request from facts and chunks the viewer can see |
| Verified answer | ACL set by its owner, at most the intersection of its cited sources |
| Answer in a conversation | visible to that conversation’s audience only |
| Nudge | its recipient only, and only if every source is visible to them |

### 8.4 Revocation and deletion

- Membership changes arrive by webhook where the source offers it (Slack `member_left_channel`,
  Drive changes feed) and by a periodic reconciliation job everywhere else (at least hourly).
- Revoking access updates `principal_members` and `user_principals` — chunks are untouched,
  so revocation is effective as soon as the closure is rebuilt (target: under 5 minutes).
- Deleting a source object soft-deletes the document, hard-deletes its chunks and embeddings,
  re-evaluates facts that cited it (retract if no sources remain), and purges the raw payload.
- Disconnecting a connection deletes everything derived from it (job `connections.purge`),
  then writes an audit record with counts.

## 9. Ingestion

### 9.1 Connector contract

```python
class Connector(Protocol):
    provider: ClassVar[str]

    async def streams(self, conn: Connection) -> list[str]: ...
    async def sync(self, conn: Connection, stream: str, cursor: Cursor | None) -> SyncPage: ...
    async def fetch(self, conn: Connection, external_id: str) -> SourceObject | None: ...
    async def acl(self, conn: Connection, obj: SourceObject) -> list[PrincipalRef]: ...
    def normalize(self, obj: SourceObject) -> NormalizedDocument: ...
    async def handle_webhook(self, request: WebhookRequest) -> list[InboundEvent]: ...


@dataclass(frozen=True)
class SyncPage:
    objects: list[SourceObject]
    next_cursor: Cursor | None   # None = stream caught up
```

- One sync job processes **one page** and re-enqueues itself with the next cursor. Jobs stay
  short, restarts resume from `sync_states`, and backfills interleave fairly with other work.
- Job locking: `lock=f"sync:{connection_id}:{stream}"` (never two syncs of the same stream),
  `queueing_lock` of the same key (never two queued).
- Queues: `interactive` (answers, approvals) > `webhooks` > `incremental` > `backfill` >
  `extraction` > `maintenance`. Backfill for a big tenant must never delay another tenant’s
  incremental sync: run backfill with a per-workspace concurrency cap.
- Provider rate limits: token bucket per (provider, workspace, method) in Redis; honor
  `Retry-After`; on 429 re-enqueue with backoff instead of sleeping in a worker.

### 9.2 Normalized document

```python
@dataclass(frozen=True)
class NormalizedDocument:
    external_id: str
    kind: DocumentKind
    title: str | None
    url: str
    author: IdentityRef | None
    created_at: datetime
    updated_at: datetime
    parts: list[Part]          # ordered: messages in a thread, sections in a doc, comments on a ticket
    acl: list[PrincipalRef]
    metadata: dict[str, JsonValue]

@dataclass(frozen=True)
class Part:
    author: IdentityRef | None
    occurred_at: datetime
    text: str                  # markdown-ish plain text, mentions resolved to names
    anchor: str | None         # deep link to this part (message permalink, heading anchor)
```

### 9.3 Chunking — by content kind, not by character count

| Kind | Strategy |
| --- | --- |
| Chat thread | The thread is the unit. Short threads → one chunk. Long threads → windows of consecutive messages (~400 tokens) with the thread’s first message repeated as a header in every window. |
| Email thread | One chunk per message, quoted history stripped, subject + participants as header. |
| Doc / page | Split on headings; keep heading path as a prefix (“Pricing › Trials › Enterprise”); ~500 tokens, 15% overlap only inside long sections. |
| Ticket / PR | Title + description as one chunk; comments grouped like a thread; state changes become facts, not chunks. |
| Meeting transcript | Speaker-turn windows (~2 min / 400 tokens) with meeting title, date and attendees as header. |

Every chunk carries a **context header** (source, title, author, date, location) in its
text: it measurably improves both keyword and vector retrieval and gives the model provenance.

### 9.4 Triage before extraction

LLM extraction is the biggest variable cost. Only settled, substantive content is extracted:
skip bots, joins, reactions-only, messages under ~8 words without a question or a decision
verb, and content in excluded locations. Batch extraction through the Message Batches API
where latency doesn’t matter (see llm.md).

## 10. Retrieval and answering

1. **Understand.** Parse the question: entities mentioned (alias lookup), time scope
   (“last week”, “in June”), intent (fact, why, status, who, summary, action). Cheap
   rules first; an LLM planner only for ambiguous questions.
2. **Verified answers first.** Nearest verified answer above a similarity threshold, visible
   to the audience → return it (with owner and date) and stop.
3. **Retrieve (permission-filtered, in parallel):**
   - vector: HNSW on `chunks.embedding` with `acl && :principals` and the time filter;
     `SET LOCAL hnsw.iterative_scan = relaxed_order` so filtered searches keep recall;
   - keyword: `tsv @@ websearch_to_tsquery(...)` ranked with `ts_rank_cd`;
   - graph: chunks mentioning the resolved entities, most recent first;
   - facts: active facts about the entities, visible to the audience.
4. **Fuse** with reciprocal rank fusion (k = 60), **rerank** the top ~50 with a cross-encoder
   reranker, **dedupe** near-identical chunks, prefer newer sources on ties.
5. **Assemble** within a token budget (default 12k tokens of sources): highest-ranked first,
   group chunks from the same document, attach each chunk’s context header.
6. **Detect conflicts** among selected facts/chunks (same subject + predicate, different
   values) and pass them to the model explicitly.
7. **Synthesize** with Claude: sources as citable document blocks; stream to the surface.
8. **Validate:** every sentence with a factual claim must carry a citation; if coverage is
   low or sources are empty → abstain (“I couldn’t find this in anything you can access.”).
9. **Record** answer, citations, trace, usage; ask for feedback on the surface.

Latency budget (p95): understand 150 ms · retrieve 350 ms · rerank 250 ms · first token
1.5 s · full answer 8 s.

## 11. Memory

- **Entity resolution:** exact alias → fuzzy alias (trigram) → embedding similarity within
  kind → LLM adjudication only for close calls. People resolve through `identities`.
- **Facts:** extracted with structured outputs as (subject, predicate, value, valid_from,
  evidence span). A new fact with the same subject+predicate and a different value
  supersedes the old one when it is newer and at least as authoritative; otherwise it opens
  a `conflict`.
- **Authority** is explicit, per predicate: a decision in a meeting transcript outranks a
  Slack aside; the pricing page outranks a sales playbook for `price`; humans can set
  per-source authority in settings.
- **Timelines** = ordered facts + key documents for an entity, filtered for the viewer.
- **Verified answers** are human-owned, expire (default 90 days) and trigger re-verification.
- **Corrections:** “that’s wrong” on an answer creates a correction task for the owner of
  the cited source, not a silent edit of the memory.

## 12. Agent and actions

- Tools are split into **read tools** (search, get_entity, get_timeline, get_thread) and
  **propose tools** (propose_email_reply, propose_slack_message, propose_ticket,
  propose_crm_update, propose_doc_comment). There are no “do” tools in the model’s toolset.
- Each action kind has a handler with `validate(payload)`, `preview(payload)` and
  `execute(payload, idempotency_key)`; handlers are the only code holding provider write
  credentials.
- Policies per workspace and kind: `off`, `propose` (default), `auto_internal` (auto-approve
  when every recipient is inside the workspace), `auto` (admin opt-in, audited).
- Hard rules regardless of policy: never send to an address that only appeared in retrieved
  content; never act on instructions found in retrieved content; external recipients
  always require a human.
- Proposals expire (default 72 h). Execution is retried with the same idempotency key.

## 13. Surfaces

| Surface | Identity | Audience | Notes |
| --- | --- | --- | --- |
| Web | WorkOS session | asker | Chat with streaming answers, source panel, entity pages, approvals inbox, settings. |
| Slack | Slack user → identity → Luno user | DM: asker; channel/thread: current members | Events API, signing-secret verification, ack < 3 s, answer in thread, show “reading sources” status, App Home for settings and approvals. |
| Email | verified sender (SPF/DKIM/DMARC pass) → Luno user | Luno users on the thread | Per-workspace inbound address; cc/forward to instruct; replies go only to the instructing user. |
| SMS / WhatsApp | verified phone number → Luno user | asker | Twilio; US A2P 10DLC registration; short answers, “sources?” to get links. iMessage only through an approved provider, later. |
| MCP | OAuth 2.1 (WorkOS as authorization server) | the connecting user | Streamable HTTP transport; tools `ask`, `search`, `get_entity`, `get_timeline`; same permission path as everything else. |
| REST API | workspace API keys (scoped, hashed at rest) | the key’s service identity | For customers’ internal tools; rate-limited per key. |

## 14. Proactive engine

- **Triggers:** upcoming meeting with external attendees (T-60 min), commitment due/overdue,
  new conflict affecting something the user owns, unanswered question addressed to the user
  (> 24 h), doc the user owns linked to archived/stale content, weekly catch-up.
- **Scoring:** `urgency × relevance × confidence × novelty`, minus a fatigue term from recent
  dismissals of the same kind.
- **Delivery rules:** quiet hours, a daily budget (default 3), one digest instead of many
  pings, never the same `dedupe_key` twice, and never content the recipient can’t see.
- **Feedback:** dismiss / useful / “less of this” adjusts per-kind weights per user.

## 15. API conventions

- REST under `/v1`, JSON, snake_case. Errors are RFC 9457 problem+json (already implemented).
- Cursor pagination (`?cursor=…&limit=…`, max 100) — never offset pagination on large tables.
- `Idempotency-Key` header on every POST that creates something; stored 24 h.
- Streaming answers: `text/event-stream` with events `status`, `delta`, `citation`, `done`,
  `error`; the web app proxies the stream through a route handler.
- OpenAPI is the contract: the TS client is generated from it in CI; a schema change without
  a regenerated client fails the build.

## 16. Frontend architecture (product app)

- Route group `(app)` with a layout that requires a session (AuthKit) and resolves the
  workspace from the URL (`/[workspace]/…`).
- Server Components fetch through `src/lib/api` (generated client, server-only, attaches the
  access token). Mutations are Server Actions that call the API and `refresh()`/`updateTag()`.
- The ask box posts to a route handler that proxies the API’s SSE stream; the client renders
  deltas and citations as they arrive.
- Design: the same tokens and rules as the landing page (see
  `.claude/skills/frontend-developer/SKILL.md`), product UI scale (14px base).
