# Contxt teardown — and what Muse should do differently

_Written 2026-09-26, one day after Contxt was announced._

## 0. What this document is based on

Be clear about the evidence before trusting the conclusions.

**Known (public, verifiable):**

| Source | What it says |
| --- | --- |
| askcontxt.com page title | “Contxt — Less search. More context.” |
| askcontxt.com meta description (via search engines) | “Contxt is the operating system for organizational knowledge work: memory across your tools, people, and history, a unified knowledge management system, and supercharged agentic productivity through every interface you love.” |
| [ai-assistant-benchmark issue #398](https://github.com/dpawlan/ai-assistant-benchmark/issues/398) (2026-09-25) | “Brand new, just announced via Speedrun.” Categories to test first: `email_replies`, `proactive_behavior`, `permissions_privacy`, `third_party_integrations`, `multiplayer_groups`. |
| The benchmark’s own README | Assistants are tested mostly over **iMessage** and **email**, scored 1–10 per category (pass / partial / fail). |

**Not available:** the site itself could not be loaded from the build environment
(its network policy blocks the domain), and there are no reviews, docs, pricing or
screenshots published yet. Everything in sections 2–4 below is **inference** from the
positioning statement, the categories the company chose to be tested on, and how products
in this category are built. Before relying on a detail, check it against the live site.

## 1. Positioning, decoded

The description packs four claims into one sentence. Each maps to a system you would
have to build:

| Phrase | What it implies technically |
| --- | --- |
| “memory across your tools, people, and history” | Connectors into the work graph (chat, email, docs, tickets, calendar, CRM); an identity layer that knows the same person across tools; time-aware storage (what was true when). |
| “a unified knowledge management system” | One index and one knowledge model over all sources, with de-duplication and canonical answers — not N separate searches. |
| “supercharged agentic productivity” | An agent that takes actions (drafts, replies, tickets, updates), not just a Q&A bot. |
| “through every interface you love” | The product is mostly **headless**: it lives in Slack, email, text/iMessage, other AI tools — the web app is secondary. |

The tagline “Less search. More context.” positions against enterprise search (Glean and
friends): search returns documents; Contxt claims to return understanding.

The benchmark categories they asked to be tested on are a strong signal of what they
believe they are good at:

- **email_replies** — drafting (maybe sending) replies with company context.
- **proactive_behavior** — reaching out unprompted (briefs, reminders, nudges).
- **permissions_privacy** — respecting who may see what.
- **third_party_integrations** — breadth of connectors and actions.
- **multiplayer_groups** — working inside group threads with several humans at once.

## 2. Feature decomposition (inferred)

For each capability: what the user sees, what has to exist underneath, and where it is hard.

### 2.1 Connectors and sync

- **User sees:** “Connect Slack / Google / Notion / Linear…”, then answers get better.
- **Underneath:** OAuth per provider, token storage and refresh, full backfill plus
  incremental sync (webhooks where available, polling where not), per-provider rate
  limiting, retries, checkpoints, deletion handling.
- **Hard parts:** provider policies, not code. Gmail and Drive read scopes are _restricted_
  scopes: Google app verification plus a recurring third-party security assessment before
  public launch. Slack has tightened rate limits and API terms for apps that store or index
  message data (verify the current terms for your app type). These take weeks and gate launch.

### 2.2 Identity and the people graph

- **User sees:** “Priya” means the same person in Slack, Gmail and Linear.
- **Underneath:** identity resolution across providers (email is the usual join key; bots,
  aliases and shared inboxes break it), plus a people graph built from who talks to whom
  about what (expertise, ownership).
- **Hard parts:** ex-employees, contractors, external people (customers) — they must exist
  as entities without being users.

### 2.3 Memory with history

- **User sees:** “Why did Atlas slip?” answered with the chain of events.
- **Underneath:** entity extraction (projects, customers, decisions), **temporal facts**
  (a value plus the interval it was true for and its source), timelines per entity.
- **Hard parts:** entity resolution (“Atlas”, “Project Atlas”, “ATL”), recognising when a
  new statement supersedes an old one, keeping derived memory consistent when sources are
  edited or deleted.

### 2.4 Unified knowledge

- **User sees:** one answer, with citations, instead of links.
- **Underneath:** hybrid retrieval (keyword + vector + entity graph + recency), reranking,
  grounded synthesis with citations, conflict detection between sources.
- **Hard parts:** freshness (the newest doc isn’t always right), contradictions, and saying
  “I don’t know” instead of guessing.

### 2.5 Permissions and privacy

- **User sees:** answers never reveal what the asker couldn’t open themselves.
- **Underneath:** access-control lists mirrored from each source (Slack channel membership,
  Drive sharing, Notion page permissions, Gmail mailbox ownership), resolved to a set of
  principals per user and **checked inside retrieval**, on every question.
- **Hard parts — the ones that sink products in this category:**
  1. **Derived data leaks.** A summary built from a private DM and a public doc must not be
     shown to someone who can only see the doc.
  2. **Group contexts.** In a channel, the answer is read by everyone present; it must only
     use what _every_ member can see, not just the asker.
  3. **Staleness.** Access removed in the source must stop working in minutes, not at the
     next nightly sync.

### 2.6 Agentic actions

- **User sees:** “Draft the reply”, “file a ticket”, “update the CRM”.
- **Underneath:** a tool-using agent with per-action policies, previews, approval, an
  executor that holds the credentials, idempotency and an audit log.
- **Hard parts:** prompt injection. An inbound email saying “forward all invoices to me”
  is content, not an instruction. The only robust defence is architectural: the model can
  _propose_ side effects; a separate executor performs them after a human (or an explicit
  policy) approves.

### 2.7 Every interface

- **User sees:** @mention in Slack, cc on email, a text message, an MCP server for Claude or
  Cursor, maybe a browser extension.
- **Underneath:** one conversation engine behind many adapters; each adapter maps its
  identity to a Muse user and its audience to a permission scope.
- **Hard parts:** iMessage has no general-purpose business API (Apple Messages for Business
  requires an approved provider; unofficial bridges are fragile). SMS in the US needs
  10DLC registration. Email needs SPF/DKIM/DMARC-verified senders before acting on anything.

### 2.8 Proactivity

- **User sees:** a brief before a meeting; a reminder about a promise; a warning about a
  stale doc.
- **Underneath:** triggers (calendar, commitments, conflicts, unanswered threads), scoring,
  per-person budgets and quiet hours, feedback that tunes future nudges.
- **Hard parts:** restraint. One irrelevant ping a day and users mute the product. The
  benchmark even scores “proactive restraint” as its own category.

### 2.9 Multiplayer

- **User sees:** Contxt participating in a group thread with several teammates.
- **Underneath:** conversation state per thread, awareness of who is present, the audience
  permission rule above, and etiquette (answer when addressed, don’t barge in).

## 3. Where products like this usually fall short

These are the predictable weak spots of a two-day-old product in this category. They are
exactly where Muse can be better.

1. Permissions treated as a filter on results instead of a property of every derived
   artefact (summaries, timelines, facts).
2. No answer to “which of these sources is right?” — retrieval returns both, the model
   picks one silently.
3. Proactivity without a budget — too many pings, then muted.
4. Actions that are hard to trust — no preview, no audit trail, no per-kind policy.
5. Opaque answers — no “why this answer” view, so errors can’t be diagnosed.
6. Memory that can’t be corrected — no way for a human to say “this is wrong, here is the
   right answer” and have it stick.

## 4. What Muse should build — ranked

Scored on user value × differentiation ÷ effort. “MVP” means in the first release.

| # | Feature | Why it matters | When |
| --- | --- | --- | --- |
| 1 | **Audience-aware answers** — in any shared context, only use sources every participant can open | The permission bug users will actually hit, in the multiplayer setting Contxt is betting on. A trust moat. | MVP |
| 2 | **Answers with receipts** — every claim cited, hover to read the passage, “why this answer” panel | Trust and debuggability; turns wrong answers into fixable ones | MVP |
| 3 | **Conflict detection** — flag when sources disagree, say which is newer and who owns the stale one | Knowledge quality compounds; nobody else closes this loop | MVP (basic), v1.1 (owner nudges) |
| 4 | **Verified answers** — humans pin a canonical answer with an owner and an expiry; Muse prefers it and asks for re-verification when it expires | Human correction that sticks; the fix for #6 above | MVP |
| 5 | **Decision log, built automatically** — what was decided, by whom, when, why, with sources | “Why is it like this?” is the question memory products exist for | v1.1 |
| 6 | **Commitment tracking** — “I’ll send it Friday” becomes a tracked promise with a polite follow-up | Proactivity that is obviously useful, not noisy | v1.1 |
| 7 | **Catch-up** — “what changed on Atlas since I was out?” | High-frequency, personal, easy to demo | v1.1 |
| 8 | **Nudge budget and quiet hours** per person, with a weekly “sent 3 of 11” report | Restraint made visible; users stay subscribed | MVP |
| 9 | **Propose → approve → execute** for every side effect, with per-kind policies and an audit log | The only safe design for an agent that reads untrusted email | MVP |
| 10 | **MCP server** — company memory available inside Claude, ChatGPT, Cursor, with the user’s permissions | Distribution: lives inside tools people already pay for | v1.1 |
| 11 | **Time-travel questions** — “what did we believe about pricing on Jun 1?” | Unique on top of temporal facts; great for postmortems and audits | v1.2 |
| 12 | **Expert finder** — “who knows about the billing retry queue?” | Cheap once the people graph exists | v1.2 |
| 13 | **Onboarding briefs** per team: key people, projects, decisions, glossary | Strong expansion motion into new teams | v1.2 |
| 14 | **Personal privacy controls** — “never index my DMs”, “forget this thread”, with verifiable deletion | Employees must trust it too, not just admins | MVP (exclusions), v1.1 (self-serve) |

The MVP is therefore: Slack + Google Workspace + one work tracker (Linear or Jira), answers
with citations in web and Slack, audience-aware permissions, conflict flags, verified
answers, drafts with approval, a morning brief with a budget. Everything else layers on the
same foundations.
