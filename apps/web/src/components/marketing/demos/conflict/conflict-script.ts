// The conflict figure: two documents disagree about the free trial. Luno works out which is
// current, answers from it, asks the owner of the stale one to fix it, and — once
// someone verifies the answer — answers the next person without searching at all.
//
// A pure function of time with two gates where the figure waits for the reader:
// “Ask Marcus” and “Verify as Dana”. Halcyon universe, Thursday Sep 24, 2026.
import type { Block, DemoSource, Step } from "../../live-demo/scenarios"
import { answerLength, type Status } from "../../live-demo/timeline"

export const question = "how long is the free trial? A customer says we promised 30 days."
export const followUp = "how long is the trial again?"

export const steps: Step[] = [
  {
    label: "Searching pricing, playbooks and support macros",
    done: "7 matches",
    tools: ["notion", "googledrive", "slack"],
    ms: 1100,
  },
  { label: "Comparing what they say", done: "2 sources disagree", ms: 700 },
]

export const sources: DemoSource[] = [
  {
    tool: "Notion",
    icon: "notion",
    title: "Pricing · Trials",
    meta: "Updated by Dana Whitfield · Thu, Sep 3",
    excerpt: "Every plan starts with a 14-day free trial. No card required.",
  },
  {
    tool: "Google Drive",
    icon: "googledrive",
    title: "Sales playbook 2026",
    meta: "Written by Marcus Oyelaran · Thu, Mar 12",
    excerpt: "Every trial runs 30 days. Mention it early in the first call.",
  },
]

export const answer: Block[] = [
  {
    kind: "p",
    runs: [
      { strong: "14 days." },
      " The pricing page changed it on Sep 3",
      { cite: 1 },
      ". The sales playbook still says 30 days",
      { cite: 2 },
      ", but it was written in March, before the change. Want me to ask Marcus to update it?",
    ],
  },
]

export type Check = { label: string; result: string }

export const checks: Check[] = [
  { label: "Newer", result: "Pricing page, Sep 3. The playbook is from Mar 12." },
  { label: "Authority", result: "Pricing page. Marketing owns trial terms." },
  { label: "Verdict", result: "14 days. The playbook is out of date." },
]

// Real milliseconds into the figure.
const ASK_AT = 400
const STEPS_AT = 900
const stepEnds = steps.reduce<number[]>((ends, step) => {
  ends.push((ends.at(-1) ?? STEPS_AT) + step.ms)
  return ends
}, [])
const STEPS_END = stepEnds.at(-1) ?? STEPS_AT
const CARDS_AT = stepEnds[0]
const CHECKS_AT = STEPS_END + 100
const CHECK_MS = 700
const RESULT_DELAY = 420
const VERDICT_AT = CHECKS_AT + checks.length * CHECK_MS
const ANSWER_AT = VERDICT_AT + 200
const CHARS_PER_SECOND = 170
const ANSWER_END = ANSWER_AT + Math.round((answerLength(answer) / CHARS_PER_SECOND) * 1000)
const ASK_CARD_AT = ANSWER_END + 300

/** The figure waits here until the reader asks Marcus to fix the playbook. */
export const GATE_ASK = ASK_CARD_AT + 250
const EDITING_AT = GATE_ASK + 700
const FIXED_AT = GATE_ASK + 2000
const AGREE_AT = FIXED_AT + 400
/** …and here until the reader verifies the answer as Dana. */
export const GATE_VERIFY = AGREE_AT + 500
const VERIFIED_AT = GATE_VERIFY + 1
const FOLLOW_UP_AT = GATE_VERIFY + 800
const INSTANT_AT = FOLLOW_UP_AT + 500
export const CONFLICT_END = INSTANT_AT + 900

export const GATES = [GATE_ASK, GATE_VERIFY, CONFLICT_END] as const

export type ConflictFrame = {
  asked: boolean
  thinking: boolean
  steps: Status[]
  collapsed: boolean
  cards: boolean
  /** Checks on screen, and how many have their result. */
  checks: number
  results: number
  verdict: boolean
  answerChars: number
  streaming: boolean
  answered: boolean
  askCard: boolean
  requested: boolean
  editing: boolean
  fixed: boolean
  agree: boolean
  verifyCard: boolean
  verified: boolean
  followUp: boolean
  instant: boolean
  done: boolean
}

function status(t: number, start: number, end: number): Status {
  if (t >= end) return "done"
  if (t >= start) return "active"
  return "pending"
}

function countAt(t: number, start: number, every: number, total: number) {
  if (t < start) return 0
  return Math.min(total, Math.floor((t - start) / every) + 1)
}

export function conflictAt(t: number): ConflictFrame {
  return {
    asked: t >= ASK_AT,
    thinking: t >= STEPS_AT,
    steps: stepEnds.map((end, i) => status(t, i === 0 ? STEPS_AT : stepEnds[i - 1], end)),
    collapsed: t >= ANSWER_AT,
    cards: t >= CARDS_AT,
    checks: countAt(t, CHECKS_AT, CHECK_MS, checks.length),
    results: countAt(t, CHECKS_AT + RESULT_DELAY, CHECK_MS, checks.length),
    verdict: t >= VERDICT_AT,
    answerChars: Math.min(
      answerLength(answer),
      Math.max(0, Math.floor(((t - ANSWER_AT) * CHARS_PER_SECOND) / 1000)),
    ),
    streaming: t >= ANSWER_AT && t < ANSWER_END,
    answered: t >= ANSWER_END,
    askCard: t >= ASK_CARD_AT,
    requested: t > GATE_ASK,
    editing: t >= EDITING_AT && t < FIXED_AT,
    fixed: t >= FIXED_AT,
    agree: t >= AGREE_AT,
    verifyCard: t >= GATE_VERIFY - 200,
    verified: t >= VERIFIED_AT,
    followUp: t >= FOLLOW_UP_AT,
    instant: t >= INSTANT_AT,
    done: t >= CONFLICT_END,
  }
}
