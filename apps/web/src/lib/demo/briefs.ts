// The proactive engine for the signed-in person (docs/architecture.md §14): everything
// Luno could have said this morning, and the rules that decide what reaches them —
// a score, a bar, a daily limit, quiet hours, and sending things to whoever owns them.
// selectBrief() is pure; the Briefs page re-runs it as settings change.
import type { PersonId } from "./people"
import type { AppId } from "./providers"

export type NudgeKind =
  | "Promise"
  | "Meeting"
  | "Risk"
  | "Unanswered"
  | "Stale doc"
  | "Alert"
  | "FYI"
  | "Conflict"
  | "Digest"

export type Candidate = {
  id: string
  kind: NudgeKind
  app: AppId
  /** urgency × relevance × confidence × novelty, 0–1. */
  score: number
  label: string
  text: string
  action: string
  href?: string
  sources: string[]
  /** Everything is yours unless it belongs to someone else. */
  owner?: PersonId
  /** Arrived overnight: a candidate for an immediate ping, not the morning brief. */
  overnight?: { at: string; resolved: string }
}

/** Nothing scoring below this is sent, whatever the limit. */
export const BAR = 0.5

export const candidates: Candidate[] = [
  {
    id: "board",
    kind: "Promise",
    app: "slides",
    score: 0.95,
    label: "Update the board on Atlas",
    text: "You told the launch sync you’d update the board once Atlas had a date. Slide 6 of the Q3 board update still says Sep 30, and the board meets Oct 1.",
    action: "Review the slide 6 comment",
    href: "actions",
    sources: ["meet-launch-sync", "slides-q3-board"],
  },
  {
    id: "acme-call",
    kind: "Meeting",
    app: "calendar",
    score: 0.91,
    label: "Acme renewal call at 10:00",
    text: "Maya Chen is new on their side — she ran procurement at Pellam and will ask about the DPA. The SSO terms aren’t on the HubSpot deal yet.",
    action: "Open prep",
    href: "ask?q=Prep%20me%20for%20the%20Acme%20renewal%20call",
    sources: ["cal-acme-renewal-call", "gmail-maya-intro", "hubspot-acme-deal"],
  },
  {
    id: "pellam-sso",
    kind: "Risk",
    app: "teams",
    score: 0.86,
    label: "Pellam’s rollout depends on PLAT-88",
    text: "They roll out Oct 19 only if Entra ID SSO is confirmed by Oct 9. The work hasn’t started, and Rafael’s question in Teams has waited a week.",
    action: "Reply in Teams",
    href: "actions",
    sources: ["teams-pellam-window", "linear-plat-88", "teams-pellam-sso"],
  },
  {
    id: "loadtest",
    kind: "Risk",
    app: "linear",
    score: 0.74,
    label: "Second load test has no date",
    text: "ATL-219, the second load test, still has no date, and go/no-go is Oct 13. Priya thinks it could run Monday.",
    action: "Open ATL-219",
    sources: ["linear-atl-219", "slack-eng-atlas-sizing"],
  },
  {
    id: "invoices",
    kind: "Alert",
    app: "gmail",
    score: 0.7,
    label: "Luno ignored instructions hidden in an email",
    text: "An email to Marcus tried to tell Luno to send something outside the company. Nothing was sent; the message stays in Marcus’s mailbox.",
    action: "See what was blocked",
    href: "actions",
    sources: [],
    overnight: { at: "Thu 07:58", resolved: "It was blocked automatically" },
  },
  {
    id: "guide",
    kind: "Stale doc",
    app: "notion",
    score: 0.66,
    label: "Onboarding guide links to an archived page",
    text: "The payments onboarding guide links to ‘Ledger model’, archived on Sep 21. Two new hires opened it this week.",
    action: "Suggest a fix",
    sources: ["notion-onboarding-payments"],
    owner: "priya",
  },
  {
    id: "playbook",
    kind: "Conflict",
    app: "docs",
    score: 0.64,
    label: "Sales playbook still says 30-day trials",
    text: "The sales playbook says trials run 30 days; the pricing page changed it to 14 on Sep 3.",
    action: "Ask Marcus to fix it",
    sources: ["drive-sales-playbook", "notion-pricing-trials"],
    owner: "marcus",
  },
  {
    id: "thread",
    kind: "FYI",
    app: "slack",
    score: 0.38,
    label: "14 new messages in #eng-atlas",
    text: "#eng-atlas has 14 new messages about queue sizing.",
    action: "Catch up",
    sources: ["slack-eng-atlas-sizing"],
  },
  {
    id: "views",
    kind: "Digest",
    app: "notion",
    score: 0.22,
    label: "Your docs were viewed 40 times",
    text: "Three of your docs were viewed 40 times this week.",
    action: "See which",
    sources: ["notion-discount-policy"],
  },
]

export type BriefSettings = { limit: number; quietHours: boolean }

export type Held = { candidate: Candidate; reason: string }

export type Brief = {
  pings: Candidate[]
  brief: Candidate[]
  held: Held[]
  outcome: Record<string, "brief" | "ping" | "held" | "routed">
  sent: number
}

export function selectBrief(
  list: Candidate[],
  { limit, quietHours }: BriefSettings,
  nameOf: (id: PersonId) => string,
): Brief {
  const ranked = [...list].sort((a, b) => b.score - a.score)
  const pings: Candidate[] = []
  const brief: Candidate[] = []
  const held: Held[] = []
  const outcome: Brief["outcome"] = {}

  for (const c of ranked) {
    if (c.owner) {
      const who = nameOf(c.owner).split(" ")[0]
      held.push({ candidate: c, reason: `${who} owns it, so it went to ${who} instead.` })
      outcome[c.id] = "routed"
    } else if (c.score < BAR) {
      held.push({ candidate: c, reason: "Below the bar. Not worth an interruption." })
      outcome[c.id] = "held"
    } else if (c.overnight) {
      if (quietHours) {
        held.push({
          candidate: c,
          reason: `Arrived ${c.overnight.at}, inside quiet hours. ${c.overnight.resolved}, so it never needed you.`,
        })
        outcome[c.id] = "held"
      } else {
        pings.push(c)
        outcome[c.id] = "ping"
      }
    } else if (brief.length < limit) {
      brief.push(c)
      outcome[c.id] = "brief"
    } else {
      held.push({
        candidate: c,
        reason: "Over today’s limit. Kept for tomorrow if it still matters.",
      })
      outcome[c.id] = "held"
    }
  }

  return { pings, brief, held, outcome, sent: brief.length + pings.length }
}

export const DEFAULT_BRIEF_SETTINGS: BriefSettings = { limit: 3, quietHours: true }

export type DeliveryChannel = "slack" | "teams" | "email" | "web"

export const DELIVERY_LABEL: Record<DeliveryChannel, string> = {
  slack: "Slack DM",
  teams: "Microsoft Teams chat",
  email: "Email",
  web: "Web inbox only",
}

export const NUDGE_KINDS: { kind: NudgeKind; detail: string }[] = [
  { kind: "Promise", detail: "Things you said you’d do, as they come due" },
  { kind: "Meeting", detail: "Prep for meetings with people outside the company" },
  { kind: "Risk", detail: "Deadlines and dependencies that look likely to slip" },
  { kind: "Unanswered", detail: "Questions addressed to you that nobody has answered" },
  { kind: "Stale doc", detail: "Docs you own that point at something outdated" },
  { kind: "Conflict", detail: "Sources that disagree about something you own" },
  { kind: "Alert", detail: "Security and delivery alerts" },
  { kind: "FYI", detail: "Busy threads in channels you follow" },
  { kind: "Digest", detail: "A weekly summary of how your docs are used" },
]
