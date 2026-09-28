// The four "where it works" apps. Each is a short script that plays when its tab
// is shown, and each frame is a pure function: slackAt(t), mailAt(t), phoneAt(t,
// picks), terminalAt(t, choice). What the reader does (tap a quick reply, allow a
// tool) is an input to the function, never hidden state inside it.
// Halcyon universe, Thursday Sep 24, 2026: the Acme renewal call is at 10:00.
import { people, type Person } from "../../demo-data"
import type { Block, DemoSource } from "../../live-demo/scenarios"
import { answerLength, type Status } from "../../live-demo/timeline"

function status(t: number, start: number, end: number): Status {
  if (t >= end) return "done"
  if (t >= start) return "active"
  return "pending"
}

function typedChars(t: number, start: number, ms: number, text: string) {
  if (t < start) return 0
  return Math.min(text.length, Math.ceil(((t - start) / ms) * text.length))
}

function streamed(t: number, start: number, cps: number, total: number) {
  return Math.min(total, Math.max(0, Math.floor(((t - start) * cps) / 1000)))
}

// ── Slack ─────────────────────────────────────────────────────────────────────

export const slack = {
  channel: "deal-acme",
  topic: "Acme FY27 renewal · due Oct 30",
  members: [people.tom, people.marcus, people.dana] as Person[],
  history: {
    author: people.tom,
    time: "16:02",
    text: "Marcus, let’s make sure SSO pricing doesn’t surprise them again.",
  },
  asker: people.marcus,
  question: "what did we promise Acme on SSO pricing?",
  status: "is reading the Jun 12 call, the order form and the deal…",
  answer: [
    {
      kind: "p",
      runs: [
        "On the Jun 12 call you offered SSO at the Team price if they renew by Oct 30",
        { cite: 1 },
        ". It’s in the order form draft",
        { cite: 2 },
        " but not on the deal in HubSpot yet",
        { cite: 3 },
        ". Want me to add it?",
      ],
    },
  ] satisfies Block[],
  sources: [
    {
      tool: "Google Meet",
      icon: "googlemeet",
      title: "Acme renewal call · transcript 22:15",
      meta: "Fri, Jun 12",
      excerpt: "Marcus: If you renew by the end of October, we’ll include SSO at the Team price.",
    },
    {
      tool: "Google Drive",
      icon: "googledrive",
      title: "Acme order form v3 (draft)",
      meta: "Edited by Marcus Oyelaran · Tue, Sep 22",
      excerpt: "SSO at the Team price, included if the renewal is countersigned by Oct 30.",
    },
    {
      tool: "HubSpot",
      icon: "hubspot",
      title: "Acme — FY27 renewal",
      meta: "Deal · updated Wed, Sep 23",
      excerpt: "Stage: contract sent. Amount $84,000. No notes since Jun 3.",
    },
  ] satisfies DemoSource[],
}

const S_TYPE_AT = 700
const S_TYPE_MS = 1400
const S_SEND = S_TYPE_AT + S_TYPE_MS + 350
const S_STATUS = S_SEND + 350
const S_ANSWER = S_STATUS + 1500
const S_CPS = 150
const S_ANSWER_END = S_ANSWER + Math.round((answerLength(slack.answer) / S_CPS) * 1000)
const S_SOURCES = S_ANSWER_END + 150
const S_ACTIONS = S_SOURCES + 250
export const SLACK_END = S_ACTIONS + 200

export function slackAt(t: number) {
  return {
    /** Characters in Marcus’s composer; empty once sent. */
    typed: t < S_SEND ? typedChars(t, S_TYPE_AT, S_TYPE_MS, slack.question) : 0,
    sent: t >= S_SEND,
    working: t >= S_STATUS && t < S_ANSWER,
    answerChars: streamed(t, S_ANSWER, S_CPS, answerLength(slack.answer)),
    streaming: t >= S_ANSWER && t < S_ANSWER_END,
    sources: t >= S_SOURCES,
    actions: t >= S_ACTIONS,
    done: t >= SLACK_END,
  }
}

// ── Mail ──────────────────────────────────────────────────────────────────────

export const mail = {
  subject: "Re: Acme order form",
  earlier: {
    from: "Jordan Lee",
    time: "Wed, Sep 23, 17:48",
    text: "Here’s the order form with SSO at the Team price. Legal is reviewing it on our side this week.",
  },
  message:
    "Thanks Jordan — looping in Luno. Luno, log this on the Acme deal and remind me on Friday if they haven’t signed.",
  reply:
    "Logged on the Acme deal in HubSpot. I’ll check at 9:00 on Friday and message you if the order form is still unsigned.",
  note: "Note on Acme — FY27 renewal",
  reminder: "Reminder · Fri, Sep 25, 9:00",
}

const M_SENT = 400
const M_READING = 1000
const M_REPLY = 2300
const M_CHIPS = 2900
const M_TOAST = 3300
export const MAIL_END = 3600

export function mailAt(t: number) {
  return {
    sent: t >= M_SENT,
    reading: t >= M_READING && t < M_REPLY,
    replied: t >= M_REPLY,
    chips: t >= M_CHIPS,
    toast: t >= M_TOAST,
    done: t >= MAIL_END,
  }
}

// ── Phone ─────────────────────────────────────────────────────────────────────

export const phone = {
  opener: "walking into acme — anything I should know?",
  answer:
    "Three things. Renewal is Oct 30. They pushed on SSO pricing in June, and you offered the Team price if they renew on time. And Maya Chen joins the call; she ran procurement at Pellam and will ask about the DPA.",
  followUps: [
    {
      id: "sources",
      ask: "sources?",
      reply: [
        "1. Renewal call, Fri Jun 12",
        "2. Order form v3, edited Tue",
        "3. Intro from Jordan Lee, Mon Sep 14",
      ],
    },
    {
      id: "maya",
      ask: "who’s maya?",
      reply: [
        "Maya Chen, Acme’s new head of procurement. She joined from Pellam on Sep 14 and she’s on the 10:00 call.",
      ],
    },
  ],
} as const

export type FollowUpId = (typeof phone.followUps)[number]["id"]
/** A quick reply the reader tapped, and the playhead time they tapped it. */
export type Pick = { id: FollowUpId; at: number }

const P_ASK = 400
const P_TYPING = 900
const P_REPLY = 2100
const P_SUGGEST = 2600
const PHONE_BASE_END = 2700
const PICK_TYPING = 300
const PICK_REPLY = 1300
const PICK_HOLD = 200

export function phoneEnd(picks: Pick[]) {
  return Math.max(PHONE_BASE_END, ...picks.map((p) => p.at + PICK_REPLY + PICK_HOLD))
}

export function phoneAt(t: number, picks: Pick[]) {
  const followUps = picks.map((p) => ({
    id: p.id,
    typing: t >= p.at + PICK_TYPING && t < p.at + PICK_REPLY,
    replied: t >= p.at + PICK_REPLY,
  }))
  const busy = followUps.some((f) => !f.replied)
  return {
    asked: t >= P_ASK,
    typing: t >= P_TYPING && t < P_REPLY,
    replied: t >= P_REPLY,
    followUps,
    /** Quick replies not used yet; hidden while Luno is still answering. */
    suggestions:
      t >= P_SUGGEST && !busy
        ? phone.followUps.filter((f) => !picks.some((p) => p.id === f.id)).map((f) => f.id)
        : [],
    done: t >= phoneEnd(picks),
  }
}

// ── Terminal ──────────────────────────────────────────────────────────────────

export const terminal = {
  cwd: "~/src/edge-proxy",
  who: people.leo,
  prompt: "why did we turn off HTTP/2 on the edge proxy? can we turn it back on?",
  intro: "I’ll check Luno for the history.",
  calls: [
    {
      name: "luno · search",
      args: "query: “HTTP/2 edge proxy disabled”",
      result: "4 results: PR #1893, INC-77 postmortem, 2 threads in #infra",
    },
    {
      name: "luno · get_timeline",
      args: "entity: “edge proxy”",
      result: "6 events, Mar 2 – Jul 22",
    },
  ],
  answer: [
    "It was disabled in PR #1893 on Mar 4, after INC-77 (load balancer timeouts). The postmortem says to turn it back on once the load balancer upgrade lands, and that finished on Jul 22.",
    "So probably yes. Priya owns the proxy config; worth a heads-up before you flip it.",
  ],
  sources: "Sources: github #1893 · INC-77 postmortem · #infra, Jul 22",
  declined:
    "Okay, I won’t use Luno. The config shows HTTP/2 is off, but not why, or whether it’s safe to turn back on.",
}

export type Choice = "yes" | "no" | null

const T_TYPE_AT = 500
const T_TYPE_MS = 1500
const T_SUBMIT = T_TYPE_AT + T_TYPE_MS + 250
const T_INTRO = T_SUBMIT + 400
/** The terminal waits here for the reader to allow the tool, or not. */
export const TERMINAL_GATE = T_INTRO + 450
const CALL_AT = [TERMINAL_GATE + 150, TERMINAL_GATE + 1100]
const CALL_MS = 750
const T_ANSWER = CALL_AT[1] + CALL_MS + 250
const T_CPS = 230
const answerChars = terminal.answer.join("").length
const T_ANSWER_END = T_ANSWER + Math.round((answerChars / T_CPS) * 1000)
const T_SOURCES = T_ANSWER_END + 200
const T_DECLINED = TERMINAL_GATE + 300

export function terminalEnd(choice: Choice) {
  if (choice === "no") return T_DECLINED + 400
  return T_SOURCES + 400
}

export function terminalAt(t: number, choice: Choice) {
  const allowed = choice === "yes" && t > TERMINAL_GATE
  return {
    /** Characters in the input box; empty once submitted. */
    typed: t < T_SUBMIT ? typedChars(t, T_TYPE_AT, T_TYPE_MS, terminal.prompt) : 0,
    submitted: t >= T_SUBMIT,
    intro: t >= T_INTRO,
    asking: t >= TERMINAL_GATE && choice === null,
    choice: t > TERMINAL_GATE ? choice : null,
    calls: CALL_AT.map((at) => (allowed ? status(t, at, at + CALL_MS) : "pending")),
    answerChars: allowed ? streamed(t, T_ANSWER, T_CPS, answerChars) : 0,
    streaming: allowed && t >= T_ANSWER && t < T_ANSWER_END,
    sources: allowed && t >= T_SOURCES,
    declined: choice === "no" && t >= T_DECLINED,
    done: choice !== null && t >= terminalEnd(choice),
  }
}
