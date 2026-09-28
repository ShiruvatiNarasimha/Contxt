// What Luno has learned from the corpus: entities, dated facts, timelines, decisions,
// conflicts, verified answers and commitments (docs/architecture.md §6.5, §11).
// Every derived item names its source documents, and it is shown to a person only if
// they can open all of them (principle 2). Nothing here is stored per viewer; pages
// filter it at request time.
import type { PersonId } from "./people"

// ── Entities ──────────────────────────────────────────────────────────────────

export type EntityKind = "project" | "customer" | "topic"

export type FactStatus = "current" | "superseded" | "proposed" | "open" | "done" | "disputed"

export type Fact = {
  predicate: string
  value: string
  status: FactStatus
  /** When it became true in the world (or was said). */
  from: string
  /** When it stopped being true. */
  to?: string
  source: string
  by?: PersonId
}

export type EventKind =
  "decision" | "risk" | "change" | "milestone" | "proposal" | "upcoming" | "note"

export type TimelineEvent = {
  date: string
  kind: EventKind
  text: string
  source: string
}

export type Health = "on-track" | "at-risk" | "blocked" | "done"

export type Entity = {
  id: string
  kind: EntityKind
  name: string
  aliases: string[]
  tagline: string
  owner: PersonId
  status: string
  health: Health
  people: { id: PersonId; role: string }[]
  facts: Fact[]
  timeline: TimelineEvent[]
  metrics?: { label: string; value: string }[]
  /** Documents that belong on the page besides the ones facts cite. */
  related: string[]
}

export const entities: Entity[] = [
  {
    id: "atlas",
    kind: "project",
    name: "Atlas",
    aliases: ["atlas", "project atlas", "atl", "durable retries"],
    tagline: "Payment retries on a durable queue, so failed charges are retried in minutes.",
    owner: "priya",
    status: "Launching Oct 14",
    health: "at-risk",
    people: [
      { id: "priya", role: "Owner" },
      { id: "elena", role: "Product" },
      { id: "ravi", role: "Sponsor" },
      { id: "kenji", role: "Load testing" },
      { id: "leo", role: "Queue" },
      { id: "dana", role: "Customer comms" },
      { id: "sofia", role: "Decided the date" },
    ],
    facts: [
      {
        predicate: "Launch date",
        value: "Sep 30",
        status: "superseded",
        from: "2026-08-04",
        to: "2026-09-11",
        source: "meet-atlas-kickoff",
        by: "sofia",
      },
      {
        predicate: "Launch date",
        value: "Oct 14",
        status: "proposed",
        from: "2026-09-10",
        to: "2026-09-11",
        source: "slack-eng-atlas-proposal",
        by: "priya",
      },
      {
        predicate: "Launch date",
        value: "Oct 14",
        status: "current",
        from: "2026-09-11",
        source: "meet-launch-sync",
        by: "sofia",
      },
      {
        predicate: "Launch date",
        value: "Oct 14",
        status: "current",
        from: "2026-09-11",
        source: "notion-atlas-plan",
        by: "elena",
      },
      {
        predicate: "Owner",
        value: "Priya Raman",
        status: "current",
        from: "2026-08-04",
        source: "meet-atlas-kickoff",
        by: "sofia",
      },
      {
        predicate: "Owner",
        value: "Priya Raman",
        status: "current",
        from: "2026-09-11",
        source: "notion-atlas-plan",
        by: "elena",
      },
      {
        predicate: "Risk",
        value: "Retries fail the load test above 2k rps",
        status: "open",
        from: "2026-09-09",
        source: "linear-atl-212",
        by: "priya",
      },
      {
        predicate: "Fix",
        value: "Retries move to the durable queue (PR #2219)",
        status: "open",
        from: "2026-09-18",
        source: "github-pr-2219",
        by: "priya",
      },
      {
        predicate: "Second load test",
        value: "No date yet",
        status: "open",
        from: "2026-09-11",
        source: "linear-atl-219",
        by: "ravi",
      },
      {
        predicate: "Second load test",
        value: "Could run Mon, Sep 28 if the flag is green",
        status: "proposed",
        from: "2026-09-23",
        source: "slack-eng-atlas-sizing",
        by: "priya",
      },
      {
        predicate: "First customers",
        value: "Acme, Pellam, Orbit Freight",
        status: "current",
        from: "2026-09-11",
        source: "notion-atlas-plan",
        by: "elena",
      },
      {
        predicate: "Customer note",
        value: "Sent Sep 14",
        status: "done",
        from: "2026-09-14",
        source: "slack-launch-atlas-note",
        by: "dana",
      },
      {
        predicate: "Go/no-go",
        value: "Tue, Oct 13",
        status: "current",
        from: "2026-09-11",
        source: "cal-atlas-go-no-go",
        by: "elena",
      },
    ],
    timeline: [
      {
        date: "2026-08-04",
        kind: "decision",
        text: "Kickoff: launch set for Sep 30, Priya owns it",
        source: "meet-atlas-kickoff",
      },
      {
        date: "2026-08-20",
        kind: "milestone",
        text: "Load test harness ready for 1k, 2k and 3k rps",
        source: "slack-eng-atlas-harness",
      },
      {
        date: "2026-08-27",
        kind: "change",
        text: "Jitter added to retry backoff",
        source: "linear-atl-205",
      },
      {
        date: "2026-08-28",
        kind: "note",
        text: "Q3 board update says Atlas launches Sep 30",
        source: "slides-q3-board",
      },
      {
        date: "2026-09-09",
        kind: "risk",
        text: "Retries fail the load test above 2k rps",
        source: "linear-atl-212",
      },
      {
        date: "2026-09-10",
        kind: "proposal",
        text: "Priya proposes two more weeks and a second load test",
        source: "slack-eng-atlas-proposal",
      },
      {
        date: "2026-09-11",
        kind: "decision",
        text: "Launch moved to Oct 14 at the launch sync",
        source: "meet-launch-sync",
      },
      {
        date: "2026-09-11",
        kind: "change",
        text: "Launch plan updated to Oct 14",
        source: "notion-atlas-plan",
      },
      {
        date: "2026-09-14",
        kind: "milestone",
        text: "Customer note sent to Acme, Pellam and Orbit Freight",
        source: "slack-launch-atlas-note",
      },
      {
        date: "2026-09-18",
        kind: "change",
        text: "PR #2219 moves retries to the durable queue",
        source: "github-pr-2219",
      },
      {
        date: "2026-09-21",
        kind: "note",
        text: "Pellam proposes rolling out Oct 19–23, the week after launch",
        source: "teams-pellam-window",
      },
      {
        date: "2026-09-23",
        kind: "change",
        text: "Queue partitions raised from 8 to 12",
        source: "github-pr-2226",
      },
      {
        date: "2026-09-23",
        kind: "proposal",
        text: "Second load test could run Mon, Sep 28 if the flag is green",
        source: "slack-eng-atlas-sizing",
      },
      {
        date: "2026-09-24",
        kind: "change",
        text: "ATL-224 created to schedule the second load test",
        source: "linear-atl-224",
      },
      { date: "2026-10-13", kind: "upcoming", text: "Go/no-go", source: "cal-atlas-go-no-go" },
      { date: "2026-10-14", kind: "upcoming", text: "Launch", source: "notion-atlas-plan" },
    ],
    metrics: [
      { label: "Sources", value: "51" },
      { label: "Decisions", value: "3" },
      { label: "Open risks", value: "2" },
    ],
    related: ["notion-atlas-faq", "slack-marketing-launch", "linear-atl-205"],
  },
  {
    id: "acme",
    kind: "customer",
    name: "Acme",
    aliases: ["acme", "acme corp", "acme renewal"],
    tagline: "Launch customer for Atlas. FY27 renewal due Oct 30.",
    owner: "marcus",
    status: "Renewal due Oct 30",
    health: "at-risk",
    people: [
      { id: "jordan", role: "VP Operations" },
      { id: "maya", role: "Head of Procurement · new" },
      { id: "marcus", role: "Account executive" },
      { id: "grace", role: "Customer success" },
    ],
    facts: [
      {
        predicate: "Renewal",
        value: "$84,000 · due Oct 30",
        status: "current",
        from: "2026-09-23",
        source: "hubspot-acme-deal",
        by: "marcus",
      },
      {
        predicate: "Stage",
        value: "Contract sent",
        status: "current",
        from: "2026-09-23",
        source: "hubspot-acme-deal",
        by: "marcus",
      },
      {
        predicate: "Promised",
        value: "SSO at the Team price if renewed by Oct 30",
        status: "open",
        from: "2026-06-12",
        source: "meet-acme-renewal-jun12",
        by: "marcus",
      },
      {
        predicate: "Promised",
        value: "SSO at the Team price if countersigned by Oct 30",
        status: "current",
        from: "2026-09-22",
        source: "drive-acme-order-form",
        by: "marcus",
      },
      {
        predicate: "Discount ceiling",
        value: "12% for a two-year term",
        status: "current",
        from: "2026-09-16",
        source: "slack-leadership-discount",
        by: "sofia",
      },
      {
        predicate: "New contact",
        value: "Maya Chen, Head of Procurement (ex-Pellam)",
        status: "current",
        from: "2026-09-14",
        source: "gmail-maya-intro",
        by: "jordan",
      },
      {
        predicate: "Open issue",
        value: "CSV exports fail above ~40k rows (SUP-481)",
        status: "open",
        from: "2026-09-02",
        source: "linear-sup-481",
        by: "jonah",
      },
    ],
    timeline: [
      {
        date: "2026-06-12",
        kind: "decision",
        text: "Marcus offers SSO at the Team price for an on-time renewal",
        source: "meet-acme-renewal-jun12",
      },
      {
        date: "2026-09-02",
        kind: "risk",
        text: "SUP-481: their weekly CSV export fails above ~40k rows",
        source: "linear-sup-481",
      },
      {
        date: "2026-09-14",
        kind: "change",
        text: "Maya Chen joins as Head of Procurement",
        source: "gmail-maya-intro",
      },
      {
        date: "2026-09-14",
        kind: "milestone",
        text: "Atlas customer note sent",
        source: "slack-launch-atlas-note",
      },
      {
        date: "2026-09-16",
        kind: "decision",
        text: "Leadership caps the discount at 12% for two years",
        source: "slack-leadership-discount",
      },
      {
        date: "2026-09-21",
        kind: "change",
        text: "PR #2231 fixes the CSV export, waiting on review",
        source: "github-pr-2231",
      },
      {
        date: "2026-09-22",
        kind: "change",
        text: "Order form v3 includes the SSO terms",
        source: "drive-acme-order-form",
      },
      {
        date: "2026-09-23",
        kind: "milestone",
        text: "Contract sent; Acme legal reviewing",
        source: "hubspot-acme-deal",
      },
      {
        date: "2026-09-24",
        kind: "upcoming",
        text: "Renewal call at 10:00",
        source: "cal-acme-renewal-call",
      },
      { date: "2026-10-30", kind: "upcoming", text: "Renewal due", source: "hubspot-acme-deal" },
    ],
    metrics: [
      { label: "Renewal", value: "$84k" },
      { label: "Due", value: "Oct 30" },
      { label: "Open tickets", value: "1" },
    ],
    related: ["drive-dpa", "gmail-jordan-order-form", "slack-deal-acme-sso"],
  },
  {
    id: "pellam",
    kind: "customer",
    name: "Pellam",
    aliases: ["pellam", "pellam rollout", "pellam expansion"],
    tagline:
      "Launch customer for Atlas, expanding to a second business unit. Works with us in a shared Teams channel.",
    owner: "grace",
    status: "Rollout Oct 19–23",
    health: "at-risk",
    people: [
      { id: "rafael", role: "IT director" },
      { id: "tobias", role: "Procurement" },
      { id: "grace", role: "Customer success" },
      { id: "marcus", role: "Account executive" },
    ],
    facts: [
      {
        predicate: "Expansion",
        value: "$126,000 · proposal",
        status: "current",
        from: "2026-09-16",
        source: "hubspot-pellam-deal",
        by: "marcus",
      },
      {
        predicate: "Needs",
        value: "SAML with Entra ID and group sync",
        status: "open",
        from: "2026-09-15",
        source: "teams-pellam-qbr",
        by: "rafael",
      },
      {
        predicate: "Needs",
        value: "EU data residency in the order form",
        status: "open",
        from: "2026-09-15",
        source: "teams-pellam-qbr",
        by: "tobias",
      },
      {
        predicate: "Rollout window",
        value: "Oct 19–23",
        status: "proposed",
        from: "2026-09-21",
        source: "teams-pellam-window",
        by: "grace",
      },
      {
        predicate: "Promised",
        value: "Written confirmation on SSO and residency by Oct 9",
        status: "open",
        from: "2026-09-15",
        source: "teams-pellam-qbr",
        by: "grace",
      },
      {
        predicate: "Blocker",
        value: "PLAT-88 (Entra ID group sync) not started",
        status: "open",
        from: "2026-09-18",
        source: "linear-plat-88",
        by: "felix",
      },
    ],
    timeline: [
      {
        date: "2026-08-04",
        kind: "decision",
        text: "Named a first Atlas customer at kickoff",
        source: "meet-atlas-kickoff",
      },
      {
        date: "2026-09-14",
        kind: "milestone",
        text: "Atlas customer note sent; they ask to roll out after Oct 14",
        source: "slack-launch-atlas-note",
      },
      {
        date: "2026-09-15",
        kind: "note",
        text: "QBR in Teams: Entra ID SSO and EU residency needed",
        source: "teams-pellam-qbr",
      },
      {
        date: "2026-09-16",
        kind: "change",
        text: "Expansion deal opened at $126k",
        source: "hubspot-pellam-deal",
      },
      {
        date: "2026-09-17",
        kind: "risk",
        text: "Rafael asks whether SSO will be ready by Oct 19",
        source: "teams-pellam-sso",
      },
      {
        date: "2026-09-18",
        kind: "change",
        text: "PLAT-88 created for Entra ID group sync",
        source: "linear-plat-88",
      },
      {
        date: "2026-09-21",
        kind: "proposal",
        text: "Rollout window Oct 19–23 proposed",
        source: "teams-pellam-window",
      },
      {
        date: "2026-09-22",
        kind: "risk",
        text: "Confirmation due Oct 9 and PLAT-88 hasn’t started",
        source: "slack-cs-pellam",
      },
      {
        date: "2026-10-09",
        kind: "upcoming",
        text: "Written confirmation due",
        source: "teams-pellam-qbr",
      },
      {
        date: "2026-10-19",
        kind: "upcoming",
        text: "Rollout window opens",
        source: "teams-pellam-window",
      },
    ],
    metrics: [
      { label: "Expansion", value: "$126k" },
      { label: "Rollout", value: "Oct 19" },
      { label: "Blockers", value: "1" },
    ],
    related: ["gmail-pellam-residency", "drive-dpa"],
  },
  {
    id: "orbit",
    kind: "customer",
    name: "Orbit Freight",
    aliases: ["orbit", "orbit freight"],
    tagline: "Logistics customer on Atlas’s first wave. Upsell in discovery.",
    owner: "daniel",
    status: "Upsell in discovery",
    health: "on-track",
    people: [
      { id: "ines", role: "Operations" },
      { id: "daniel", role: "Account executive" },
      { id: "grace", role: "Customer success" },
      { id: "jonah", role: "Support" },
    ],
    facts: [
      {
        predicate: "Upsell",
        value: "$38,000 · discovery",
        status: "current",
        from: "2026-09-22",
        source: "sheets-q3-pipeline",
        by: "daniel",
      },
      {
        predicate: "API limit",
        value: "600 requests a minute (stopgap)",
        status: "current",
        from: "2026-09-18",
        source: "linear-sup-497",
        by: "jonah",
      },
    ],
    timeline: [
      {
        date: "2026-09-14",
        kind: "milestone",
        text: "Atlas customer note sent",
        source: "slack-launch-atlas-note",
      },
      {
        date: "2026-09-18",
        kind: "risk",
        text: "Nightly sync hits rate limits at 02:00 UTC",
        source: "teams-orbit-rate-limits",
      },
      {
        date: "2026-09-18",
        kind: "change",
        text: "Limit raised to 600 requests a minute",
        source: "linear-sup-497",
      },
    ],
    metrics: [
      { label: "Upsell", value: "$38k" },
      { label: "Open tickets", value: "0" },
    ],
    related: [],
  },
  {
    id: "entra-sso",
    kind: "project",
    name: "Entra ID SSO",
    aliases: ["entra", "entra id", "plat-88", "scim", "group sync"],
    tagline: "SCIM group sync with Microsoft Entra ID, needed for Pellam’s rollout.",
    owner: "felix",
    status: "Not started",
    health: "blocked",
    people: [
      { id: "felix", role: "Owner" },
      { id: "grace", role: "Promised Pellam" },
      { id: "ravi", role: "Sponsor" },
    ],
    facts: [
      {
        predicate: "Needed by",
        value: "Oct 19 (Pellam rollout)",
        status: "current",
        from: "2026-09-18",
        source: "linear-plat-88",
        by: "felix",
      },
      {
        predicate: "Estimate",
        value: "One week",
        status: "current",
        from: "2026-09-18",
        source: "linear-plat-88",
        by: "felix",
      },
      {
        predicate: "Status",
        value: "Not started",
        status: "open",
        from: "2026-09-18",
        source: "linear-plat-88",
        by: "felix",
      },
    ],
    timeline: [
      {
        date: "2026-09-15",
        kind: "note",
        text: "Pellam asks for Entra ID SSO at the QBR",
        source: "teams-pellam-qbr",
      },
      {
        date: "2026-09-18",
        kind: "change",
        text: "PLAT-88 created, estimated at a week",
        source: "linear-plat-88",
      },
      {
        date: "2026-09-22",
        kind: "risk",
        text: "Grace flags it hasn’t started",
        source: "slack-cs-pellam",
      },
    ],
    related: [],
  },
  {
    id: "csv-exports",
    kind: "project",
    name: "CSV export streaming",
    aliases: ["csv", "csv export", "exports", "sup-481", "2231"],
    tagline: "Streams large exports instead of buffering them. Fixes Acme’s failing weekly export.",
    owner: "leo",
    status: "Waiting on review",
    health: "at-risk",
    people: [
      { id: "leo", role: "Author" },
      { id: "priya", role: "Reviewer" },
      { id: "jonah", role: "Support" },
    ],
    facts: [
      {
        predicate: "Fix",
        value: "PR #2231 streams rows in 5k-row pages",
        status: "open",
        from: "2026-09-21",
        source: "github-pr-2231",
        by: "leo",
      },
      {
        predicate: "Memory",
        value: "~60 MB for 200k rows (was 1.4 GB)",
        status: "current",
        from: "2026-09-21",
        source: "github-pr-2231",
        by: "leo",
      },
      {
        predicate: "Review",
        value: "Priya, promised by Wednesday",
        status: "open",
        from: "2026-09-21",
        source: "slack-support-eng-review",
        by: "priya",
      },
    ],
    timeline: [
      {
        date: "2026-09-02",
        kind: "risk",
        text: "SUP-481 opened for Acme’s failing export",
        source: "linear-sup-481",
      },
      { date: "2026-09-21", kind: "change", text: "PR #2231 opened", source: "github-pr-2231" },
      {
        date: "2026-09-21",
        kind: "proposal",
        text: "Priya: “I’ll review it by Wednesday.”",
        source: "slack-support-eng-review",
      },
    ],
    related: [],
  },
  {
    id: "settle-daily",
    kind: "project",
    name: "settle-daily",
    aliases: ["settle-daily", "settlement job", "settlement-nightly", "settlement"],
    tagline: "The renamed nightly settlement job. The old name is an alias until Oct 1.",
    owner: "leo",
    status: "Alias removal pending",
    health: "on-track",
    people: [
      { id: "leo", role: "Owner" },
      { id: "priya", role: "Payments lead" },
    ],
    facts: [
      {
        predicate: "Renamed",
        value: "settlement-nightly → settle-daily",
        status: "done",
        from: "2026-09-15",
        source: "github-pr-2207",
        by: "leo",
      },
      {
        predicate: "Old alias",
        value: "Removed Oct 1",
        status: "current",
        from: "2026-09-15",
        source: "github-pr-2207",
        by: "leo",
      },
      {
        predicate: "Open question",
        value: "Two cron jobs still call the old name",
        status: "open",
        from: "2026-09-22",
        source: "slack-payments-alias",
        by: "leo",
      },
    ],
    timeline: [
      {
        date: "2026-09-15",
        kind: "change",
        text: "Renamed to settle-daily; alias until Oct 1",
        source: "github-pr-2207",
      },
      {
        date: "2026-09-22",
        kind: "risk",
        text: "Leo asks if the alias can go; unanswered",
        source: "slack-payments-alias",
      },
      {
        date: "2026-09-23",
        kind: "note",
        text: "Staging deploy failed, fixed at 22:05",
        source: "github-run-settle-daily",
      },
    ],
    related: ["notion-settlement-runbook"],
  },
  {
    id: "pricing-trials",
    kind: "topic",
    name: "Free trial",
    aliases: ["trial", "free trial", "trial length", "trials"],
    tagline: "How long trials last, and who can extend them.",
    owner: "dana",
    status: "14 days",
    health: "at-risk",
    people: [
      { id: "dana", role: "Owns pricing" },
      { id: "marcus", role: "Sales playbook" },
      { id: "chloe", role: "Support macros" },
    ],
    facts: [
      {
        predicate: "Length",
        value: "30 days",
        status: "disputed",
        from: "2026-03-12",
        source: "drive-sales-playbook",
        by: "marcus",
      },
      {
        predicate: "Length",
        value: "14 days",
        status: "current",
        from: "2026-09-03",
        source: "notion-pricing-trials",
        by: "dana",
      },
      {
        predicate: "Extension",
        value: "Once, by 7 days, by support",
        status: "current",
        from: "2026-09-03",
        source: "notion-pricing-trials",
        by: "dana",
      },
    ],
    timeline: [
      {
        date: "2026-03-12",
        kind: "note",
        text: "Sales playbook says trials run 30 days",
        source: "drive-sales-playbook",
      },
      {
        date: "2026-09-03",
        kind: "decision",
        text: "Pricing page sets 14-day trials on every plan",
        source: "notion-pricing-trials",
      },
      {
        date: "2026-09-04",
        kind: "change",
        text: "Support macro updated to 14 days",
        source: "notion-macro-trial",
      },
      {
        date: "2026-09-24",
        kind: "risk",
        text: "A customer was told 30 days",
        source: "slack-support-trial",
      },
    ],
    related: [],
  },
]

export const entityById: Record<string, Entity> = Object.fromEntries(entities.map((e) => [e.id, e]))

// ── Decisions ─────────────────────────────────────────────────────────────────

export type Decision = {
  id: string
  title: string
  why: string
  by: PersonId
  date: string
  source: string
  entity?: string
  status: "current" | "superseded" | "proposed"
}

export const decisions: Decision[] = [
  {
    id: "d-atlas-oct14",
    title: "Atlas launches Oct 14",
    why: "Retries failed the Sep 9 load test; two weeks to move them to the durable queue.",
    by: "sofia",
    date: "2026-09-11",
    source: "meet-launch-sync",
    entity: "atlas",
    status: "current",
  },
  {
    id: "d-atlas-oct14-plan",
    title: "Atlas launches Oct 14",
    why: "Recorded in the launch plan after the launch sync.",
    by: "elena",
    date: "2026-09-11",
    source: "notion-atlas-plan",
    entity: "atlas",
    status: "current",
  },
  {
    id: "d-retries-queue",
    title: "Retries move to the durable queue before launch",
    why: "“I’d rather slip than ship this.”",
    by: "priya",
    date: "2026-09-10",
    source: "slack-eng-atlas-proposal",
    entity: "atlas",
    status: "current",
  },
  {
    id: "d-atlas-sep30",
    title: "Atlas launches Sep 30",
    why: "Set at kickoff; replaced on Sep 11.",
    by: "sofia",
    date: "2026-08-04",
    source: "meet-atlas-kickoff",
    entity: "atlas",
    status: "superseded",
  },
  {
    id: "d-acme-discount",
    title: "Acme discount capped at 12% for two years",
    why: "Anything above goes to the CEO.",
    by: "sofia",
    date: "2026-09-16",
    source: "slack-leadership-discount",
    entity: "acme",
    status: "current",
  },
  {
    id: "d-hiring-pause",
    title: "Non-engineering hiring paused until Acme and Pellam renew",
    why: "Protect runway until the two renewals close.",
    by: "sofia",
    date: "2026-09-21",
    source: "meet-leadership-weekly",
    status: "current",
  },
  {
    id: "d-oncall",
    title: "Payment incidents page the payments rotation",
    why: "#payments-oncall is retired.",
    by: "jonah",
    date: "2026-09-21",
    source: "slack-incident-process",
    status: "current",
  },
  {
    id: "d-trial",
    title: "Every plan gets a 14-day trial",
    why: "Set on the pricing page; support can extend once by 7 days.",
    by: "dana",
    date: "2026-09-03",
    source: "notion-pricing-trials",
    entity: "pricing-trials",
    status: "current",
  },
  {
    id: "d-settle",
    title: "Settlement job renamed to settle-daily",
    why: "Old name stays as an alias until Oct 1.",
    by: "leo",
    date: "2026-09-15",
    source: "github-pr-2207",
    entity: "settle-daily",
    status: "current",
  },
  {
    id: "d-orbit-limit",
    title: "Orbit Freight’s API limit raised to 600 a minute",
    why: "Stopgap until a batch endpoint exists.",
    by: "jonah",
    date: "2026-09-18",
    source: "linear-sup-497",
    entity: "orbit",
    status: "current",
  },
  {
    id: "d-pellam-window",
    title: "Pellam rollout window Oct 19–23",
    why: "Proposed, if SSO is confirmed by Oct 9.",
    by: "grace",
    date: "2026-09-21",
    source: "teams-pellam-window",
    entity: "pellam",
    status: "proposed",
  },
  {
    id: "d-http2-off",
    title: "HTTP/2 turned off on the edge proxy",
    why: "After INC-77; revert once the load balancer upgrade lands (done Jul 22).",
    by: "priya",
    date: "2026-03-04",
    source: "github-pr-1893",
    status: "current",
  },
]

// ── Conflicts ─────────────────────────────────────────────────────────────────

export type ConflictSide = { source: string; value: string; owner: PersonId }

export type Conflict = {
  id: string
  topic: string
  entity?: string
  current: ConflictSide
  stale: ConflictSide
  detected: string
  why: string
  impact: string
  status: "open" | "resolved"
  resolvedBy?: PersonId
  resolvedAt?: string
}

export const conflicts: Conflict[] = [
  {
    id: "c-trial",
    topic: "Free trial length",
    entity: "pricing-trials",
    current: { source: "notion-pricing-trials", value: "14 days", owner: "dana" },
    stale: { source: "drive-sales-playbook", value: "30 days", owner: "marcus" },
    detected: "2026-09-24T08:48",
    why: "The pricing page is newer (Sep 3 vs Mar 12) and Marketing owns trial terms.",
    impact: "Asked 6 times this month. At least one customer was quoted 30 days.",
    status: "open",
  },
  {
    id: "c-board",
    topic: "Atlas launch date",
    entity: "atlas",
    current: { source: "meet-launch-sync", value: "Oct 14", owner: "sofia" },
    stale: { source: "slides-q3-board", value: "Sep 30", owner: "sofia" },
    detected: "2026-09-11T15:02",
    why: "The launch sync decided Oct 14 on Sep 11; the deck was last edited Aug 28.",
    impact: "The board meets Oct 1.",
    status: "open",
  },
  {
    id: "c-escalation",
    topic: "Who a payment incident pages",
    current: { source: "slack-incident-process", value: "The payments rotation", owner: "jonah" },
    stale: { source: "notion-support-escalation", value: "#payments-oncall", owner: "jonah" },
    detected: "2026-09-21T10:04",
    why: "#payments-oncall was retired on Sep 21; the runbook was last edited Jun 30.",
    impact: "Opened 9 times by support this month.",
    status: "open",
  },
  {
    id: "c-refunds",
    topic: "Refunds endpoint",
    current: { source: "github-pr-2198", value: "/v2/refunds", owner: "leo" },
    stale: { source: "notion-refunds-playbook", value: "/v1/refunds", owner: "leo" },
    detected: "2026-09-08T13:34",
    why: "PR #2198 removed /v1/refunds on Sep 8.",
    impact: "Step 3 of the playbook now fails.",
    status: "open",
  },
  {
    id: "c-settle",
    topic: "Settlement job name",
    entity: "settle-daily",
    current: { source: "github-pr-2207", value: "settle-daily", owner: "leo" },
    stale: { source: "notion-settlement-runbook", value: "settlement-nightly", owner: "leo" },
    detected: "2026-09-15T11:12",
    why: "Renamed on Sep 15; the alias goes away Oct 1.",
    impact: "Steps 2–4 break on Oct 1.",
    status: "open",
  },
  {
    id: "c-sla",
    topic: "P1 first response time",
    current: { source: "notion-support-slas", value: "1 hour", owner: "chloe" },
    stale: { source: "notion-refund-policy", value: "30 minutes", owner: "chloe" },
    detected: "2026-09-09T10:20",
    why: "The SLA page is the authority for response times.",
    impact: "Resolved: the old line was removed.",
    status: "resolved",
    resolvedBy: "chloe",
    resolvedAt: "2026-09-10T15:30",
  },
]

// ── Verified answers ──────────────────────────────────────────────────────────

export type VerifiedAnswer = {
  id: string
  question: string
  answer: string
  owner: PersonId
  verified: string
  expires: string
  sources: string[]
  served: number
}

export const verifiedAnswers: VerifiedAnswer[] = [
  {
    id: "v-atlas-date",
    question: "When does Atlas launch?",
    answer: "Oct 14. It moved from Sep 30 after retries failed the Sep 9 load test.",
    owner: "priya",
    verified: "2026-09-11",
    expires: "2026-10-15",
    sources: ["notion-atlas-plan", "linear-atl-212"],
    served: 57,
  },
  {
    id: "v-refunds",
    question: "What’s our refund policy?",
    answer:
      "Full refund within 30 days of the first charge; after that, prorated refunds for annual plans only.",
    owner: "chloe",
    verified: "2026-07-12",
    expires: "2026-10-10",
    sources: ["notion-refund-policy"],
    served: 63,
  },
  {
    id: "v-discounts",
    question: "Who approves discounts above 10%?",
    answer: "10–15%: the COO. Above 15%: the CEO. Multi-year terms count toward the total.",
    owner: "tom",
    verified: "2026-08-03",
    expires: "2026-11-01",
    sources: ["notion-discount-policy"],
    served: 41,
  },
  {
    id: "v-prod-access",
    question: "How do I get production access?",
    answer:
      "Ask in #access-requests. Your manager and security approve; access lasts 8 hours and every session is logged.",
    owner: "felix",
    verified: "2026-09-01",
    expires: "2026-11-30",
    sources: ["notion-prod-access"],
    served: 28,
  },
  {
    id: "v-sla",
    question: "What’s the SLA for P1 incidents?",
    answer: "First response within 1 hour, around the clock.",
    owner: "chloe",
    verified: "2026-09-10",
    expires: "2026-12-09",
    sources: ["notion-support-slas"],
    served: 19,
  },
  {
    id: "v-dpa",
    question: "Where’s our current DPA?",
    answer: "Halcyon DPA 2026, in Drive › Sales › Security pack. EU data stays in Frankfurt.",
    owner: "hannah",
    verified: "2026-08-20",
    expires: "2026-09-27",
    sources: ["drive-dpa"],
    served: 12,
  },
]

// ── Commitments ───────────────────────────────────────────────────────────────

export type Commitment = {
  id: string
  owner: PersonId
  to: PersonId | string
  text: string
  due: string
  source: string
  status: "open" | "done" | "overdue"
}

export const commitments: Commitment[] = [
  {
    id: "p-board",
    owner: "tom",
    to: "sofia",
    text: "Update the board on the new Atlas date",
    due: "2026-10-01",
    source: "meet-launch-sync",
    status: "open",
  },
  {
    id: "p-review",
    owner: "priya",
    to: "jonah",
    text: "Review PR #2231 (CSV export fix)",
    due: "2026-09-23",
    source: "slack-support-eng-review",
    status: "overdue",
  },
  {
    id: "p-pellam",
    owner: "grace",
    to: "Pellam",
    text: "Confirm Entra ID SSO and EU residency in writing",
    due: "2026-10-09",
    source: "teams-pellam-qbr",
    status: "open",
  },
  {
    id: "p-deal",
    owner: "marcus",
    to: "tom",
    text: "Add the SSO terms to the Acme deal before the call",
    due: "2026-09-24",
    source: "slack-deal-acme-sso",
    status: "open",
  },
  {
    id: "p-note",
    owner: "dana",
    to: "sofia",
    text: "Send the Atlas note to customers",
    due: "2026-09-14",
    source: "meet-launch-sync",
    status: "done",
  },
  {
    id: "p-nadia",
    owner: "nadia",
    to: "sofia",
    text: "Tell the two open searches about the hiring pause",
    due: "2026-09-21",
    source: "meet-leadership-weekly",
    status: "done",
  },
]
