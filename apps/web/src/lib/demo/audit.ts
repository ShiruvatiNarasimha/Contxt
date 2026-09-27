// The append-only audit log (docs/architecture.md §6.6): who did what, when, to what.
// Ids and counts only — never message bodies. Session events are prepended by the
// client store as the person uses the prototype.
import type { PersonId } from "./people"

export type AuditCategory =
  "action" | "access" | "connection" | "policy" | "knowledge" | "security" | "admin"

export type AuditEvent = {
  id: string
  at: string
  actor: PersonId | "muse" | "rule"
  /** Shown after the actor: “approved”, “connected”… */
  verb: string
  object: string
  category: AuditCategory
  detail?: string
  ip?: string
}

export const auditEvents: AuditEvent[] = [
  {
    id: "ev-1",
    at: "2026-09-24T09:02",
    actor: "muse",
    verb: "proposed",
    object: "comment on Q3 board update · slide 6",
    category: "action",
    detail: "key act_8F2K · waiting for approval",
  },
  {
    id: "ev-2",
    at: "2026-09-24T08:58",
    actor: "muse",
    verb: "proposed",
    object: "note → Acme — FY27 renewal",
    category: "action",
    detail: "key act_8F2M · waiting for approval",
  },
  {
    id: "ev-3",
    at: "2026-09-24T08:34",
    actor: "muse",
    verb: "proposed",
    object: "Teams reply → Pellam × Halcyon › Rollout",
    category: "action",
    detail: "key act_8F2Q · shared channel, needs a person",
  },
  {
    id: "ev-4",
    at: "2026-09-24T08:31",
    actor: "rule",
    verb: "approved",
    object: "Linear issue → Payments (ATL-224)",
    category: "action",
    detail: "Rule “Linear issues: automatic inside Halcyon”, set by Ravi Menon",
  },
  {
    id: "ev-5",
    at: "2026-09-24T08:30",
    actor: "muse",
    verb: "sent",
    object: "morning briefs to 118 people",
    category: "action",
    detail: "412 candidates held back by limits, quiet hours or ownership",
  },
  {
    id: "ev-6",
    at: "2026-09-24T07:58",
    actor: "muse",
    verb: "blocked",
    object: "email instruction from “Acme Accounts”",
    category: "security",
    detail: "Instruction found in content; recipient only appeared in that email",
  },
  {
    id: "ev-7",
    at: "2026-09-23T17:55",
    actor: "marcus",
    verb: "approved",
    object: "email → Jordan Lee (Acme)",
    category: "action",
    detail: "key act_7X4B · sent once",
    ip: "73.162.14.8",
  },
  {
    id: "ev-8",
    at: "2026-09-23T14:10",
    actor: "tom",
    verb: "exported",
    object: "audit log, Sep 1–23",
    category: "admin",
    ip: "73.162.14.21",
  },
  {
    id: "ev-9",
    at: "2026-09-23T11:02",
    actor: "nadia",
    verb: "excluded",
    object: "#people-ops from Muse",
    category: "access",
    detail: "Nothing from the channel was fetched",
    ip: "98.44.201.7",
  },
  {
    id: "ev-10",
    at: "2026-09-22T16:40",
    actor: "muse",
    verb: "rebuilt access for",
    object: "Dana Whitfield",
    category: "access",
    detail: "Left #board-prep in Slack · 31 s after the event",
  },
  {
    id: "ev-11",
    at: "2026-09-21T10:14",
    actor: "felix",
    verb: "rotated",
    object: "API key “zapier-sync”",
    category: "security",
    ip: "81.2.69.160",
  },
  {
    id: "ev-12",
    at: "2026-09-18T09:30",
    actor: "tom",
    verb: "set",
    object: "policy “HubSpot notes” to Ask first",
    category: "policy",
    ip: "73.162.14.21",
  },
  {
    id: "ev-13",
    at: "2026-09-11T15:02",
    actor: "muse",
    verb: "detected",
    object: "conflict: Atlas launch date (board deck vs launch sync)",
    category: "knowledge",
  },
  {
    id: "ev-14",
    at: "2026-09-11T14:50",
    actor: "priya",
    verb: "verified",
    object: "answer “When does Atlas launch?”",
    category: "knowledge",
    detail: "Expires Oct 15",
  },
  {
    id: "ev-15",
    at: "2026-09-08T12:00",
    actor: "tom",
    verb: "connected",
    object: "Microsoft Teams",
    category: "connection",
    detail: "4 teams, 1,795 meeting transcripts",
    ip: "73.162.14.21",
  },
  {
    id: "ev-16",
    at: "2026-09-03T16:20",
    actor: "leo",
    verb: "disconnected",
    object: "Jira",
    category: "connection",
    detail: "Purged 18,204 documents, 91,330 chunks and 2.1 GB of raw payloads",
  },
  {
    id: "ev-17",
    at: "2026-09-01T09:05",
    actor: "chloe",
    verb: "invited",
    object: "Sam Ortiz as member",
    category: "admin",
  },
  {
    id: "ev-18",
    at: "2026-08-20T11:30",
    actor: "tom",
    verb: "enabled",
    object: "SAML SSO and SCIM provisioning",
    category: "security",
    ip: "73.162.14.21",
  },
]
