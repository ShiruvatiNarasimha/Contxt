// The brief engine: everything Muse could have told Priya on Thursday, Sep 24, and the
// rules that decide what actually reaches her (docs/architecture.md §14):
// a score, a bar nothing below gets sent, her daily limit, her quiet hours, and
// sending things to whoever owns them. Pure: selectBrief() is what the figure shows.
//
// Halcyon universe: PR #2231 is the CSV export fix Jonah is waiting on; settle-daily
// is the renamed settlement job (PR #2207), whose old alias goes on Oct 1.
import type { Tool } from "../../live-demo/scenarios"

export type Kind =
  "Promise" | "Meeting" | "Unanswered" | "Stale doc" | "Alert" | "FYI" | "Conflict" | "Digest"

export type Candidate = {
  id: string
  kind: Kind
  tool: Tool
  /** urgency × relevance × confidence × novelty, 0–1. */
  score: number
  /** One line for the ranked list. */
  label: string
  /** What the brief would say. */
  text: string
  action: string
  /** Everything is Priya’s unless it belongs to someone else. */
  owner?: string
  /** Arrived overnight: a candidate for an immediate ping, not the morning brief. */
  overnight?: { at: string; resolved: string }
}

/** Nothing scoring below this is sent, whatever the limit. */
export const BAR = 0.5

export const candidates: Candidate[] = [
  {
    id: "review",
    kind: "Promise",
    tool: "github",
    score: 0.94,
    label: "Review the CSV export fix",
    text: "You told Jonah you’d review the CSV export fix “by Wednesday.” It’s Thursday, and Acme’s renewal call is at 10:00.",
    action: "Review PR #2231",
  },
  {
    id: "sofia",
    kind: "Meeting",
    tool: "googlecalendar",
    score: 0.88,
    label: "15:00 with Sofia",
    text: "Your 15:00 with Sofia: she’ll want the Oct 14 plan, and the second load test still has no date.",
    action: "Open prep notes",
  },
  {
    id: "leo",
    kind: "Unanswered",
    tool: "slack",
    score: 0.81,
    label: "Leo’s question in #payments",
    text: "Leo asked on Tuesday whether settle-daily can drop its old alias before Oct 1. Nobody has answered.",
    action: "Reply in #payments",
  },
  {
    id: "deploy",
    kind: "Alert",
    tool: "github",
    score: 0.71,
    label: "settle-daily failed to deploy",
    text: "settle-daily failed to deploy on staging.",
    action: "Open the run",
    overnight: { at: "Wed 21:40", resolved: "Leo fixed it at 22:05" },
  },
  {
    id: "guide",
    kind: "Stale doc",
    tool: "notion",
    score: 0.66,
    label: "Onboarding guide links to an archived page",
    text: "The payments onboarding guide links to a Notion page archived on Sep 21. Two new hires opened it this week.",
    action: "Suggest a fix",
  },
  {
    id: "thread",
    kind: "FYI",
    tool: "slack",
    score: 0.38,
    label: "14 new messages in #eng-atlas",
    text: "#eng-atlas has 14 new messages about queue sizing.",
    action: "Catch up",
  },
  {
    id: "deck",
    kind: "Conflict",
    tool: "googleslides",
    score: 0.31,
    label: "Board deck still says Sep 30",
    text: "Slide 6 of the Q3 board update still says Atlas launches Sep 30.",
    action: "Leave a comment",
    owner: "Sofia",
  },
  {
    id: "views",
    kind: "Digest",
    tool: "notion",
    score: 0.22,
    label: "Your docs were viewed 40 times",
    text: "Three of your docs were viewed 40 times this week.",
    action: "See which",
  },
]

export type Settings = { limit: number; quietHours: boolean }

export type Held = { candidate: Candidate; reason: string }

export type Brief = {
  /** Sent the moment it happened, overnight. */
  pings: Candidate[]
  /** The 8:30 brief, in order. */
  brief: Candidate[]
  held: Held[]
  /** What each candidate ended up as, for the ranked list. */
  outcome: Record<string, "brief" | "ping" | "held">
  sent: number
  /** The limit had room, but nothing else cleared the bar. */
  roomLeft: number
}

export function selectBrief(list: Candidate[], { limit, quietHours }: Settings): Brief {
  const ranked = [...list].sort((a, b) => b.score - a.score)
  const pings: Candidate[] = []
  const brief: Candidate[] = []
  const held: Held[] = []

  for (const c of ranked) {
    if (c.owner) {
      held.push({ candidate: c, reason: `${c.owner} owns it, so it went to ${c.owner} instead.` })
    } else if (c.score < BAR) {
      held.push({ candidate: c, reason: "Below the bar. Not worth an interruption." })
    } else if (c.overnight) {
      if (quietHours) {
        held.push({
          candidate: c,
          reason: `Arrived ${c.overnight.at}, inside quiet hours. ${c.overnight.resolved}, so it was never sent.`,
        })
      } else {
        pings.push(c)
      }
    } else if (brief.length < limit) {
      brief.push(c)
    } else {
      held.push({
        candidate: c,
        reason: "Over today’s limit. Kept for tomorrow if it still matters.",
      })
    }
  }

  const outcome: Brief["outcome"] = {}
  for (const c of brief) outcome[c.id] = "brief"
  for (const c of pings) outcome[c.id] = "ping"
  for (const h of held) outcome[h.candidate.id] = "held"

  const eligible = ranked.filter((c) => !c.owner && !c.overnight && c.score >= BAR).length
  return {
    pings,
    brief,
    held,
    outcome,
    sent: brief.length + pings.length,
    roomLeft: Math.max(0, limit - eligible),
  }
}
