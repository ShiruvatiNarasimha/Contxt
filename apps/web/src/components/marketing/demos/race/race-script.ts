// The race: the question from the hero demo, asked two ways at the same moment.
//
// Like the hero, the figure is a pure function of time: raceAt(t) says what is
// on screen t ms after it starts. The on-screen clock runs in real time while
// Muse works, then fast-forwards through the afternoon that asking around takes.
// Everything here belongs to the Halcyon universe (../../demo-data.ts); the day
// is Thursday, Sep 24, 2026.
import { atlasSources, people, type Person } from "../../demo-data"
import type { Block, DemoSource, Step, Tool } from "../../live-demo/scenarios"
import { answerLength, type Status } from "../../live-demo/timeline"

const clock = (h: number, m: number) => h * 3600 + m * 60

/** Simulated time of day, in seconds since midnight. */
export const SIM_START = clock(10, 12)
export const SIM_END = clock(14, 40)

// Real milliseconds into the figure.
export const ASK_AT = 400
const STEPS_AT = 850
const ANSWER_GAP = 200
const CHARS_PER_SECOND = 300
const ACTION_GAP = 250
export const FAST_FORWARD_AT = 7200
const OUTCOME_GAP = 500
const HOLD = 800

export const channel = "launch-atlas"

export const aroundQuestion =
  "Does anyone know why Atlas slipped to Oct 14? The board deck still says Sep 30."
export const museQuestion = "why did Atlas slip to Oct 14? The board deck still says Sep 30."

export type AroundItem = {
  id: string
  /** Real ms at which it appears on screen… */
  at: number
  /** …and the time of day it happened. */
  sim: number
  /** No author: something Tom does on his own, between messages. */
  author?: Person
  /** Where it was said. A change of place draws a divider, like switching conversations. */
  place?: string
  text: string
  /** Someone pulled out of their own work to answer. */
  interrupts?: boolean
  /** Whose reply Tom is waiting for once this is on screen. */
  waitingOn?: string
  tools?: Tool[]
}

/** Tom’s question is on screen from ASK_AT; it waits on anyone in the channel. */
export const aroundOpening = { place: `#${channel}`, waitingOn: "a reply" }

export const around: AroundItem[] = [
  {
    id: "dana",
    at: 8200,
    sim: clock(10, 31),
    author: people.dana,
    place: `#${channel}`,
    text: "Something failed in testing, I think? Priya would know.",
    interrupts: true,
  },
  {
    id: "ask-priya",
    at: 8900,
    sim: clock(10, 33),
    author: people.tom,
    place: "Direct message · Priya Raman",
    text: "Got a minute? Why did Atlas move to Oct 14?",
    waitingOn: "Priya",
  },
  {
    id: "priya",
    at: 13300,
    sim: clock(12, 47),
    author: people.priya,
    place: "Direct message · Priya Raman",
    text: "Sorry, back-to-back all morning. Retries failed the load test — the numbers are in ATL-212. We agreed the new date at the launch sync.",
    interrupts: true,
  },
  {
    id: "digging",
    at: 14300,
    sim: clock(12, 58),
    text: "Tom opens ATL-212, scrolls back through #eng-atlas and searches Drive for “launch sync notes”: 14 results.",
    tools: ["linear", "slack", "googledrive"],
  },
  {
    id: "ask-sofia",
    at: 15800,
    sim: clock(13, 40),
    author: people.tom,
    place: "Direct message · Sofia Alvarez",
    text: "Is Oct 14 final? The board deck still says Sep 30.",
    waitingOn: "Sofia",
  },
  {
    id: "sofia",
    at: 17800,
    sim: SIM_END,
    author: people.sofia,
    place: "Direct message · Sofia Alvarez",
    text: "Final. Can you fix the deck before Monday?",
    interrupts: true,
  },
]

/** Messages that move the conversation somewhere new, e.g. from the channel into a DM. */
export const opensPlace = new Set(
  around
    .filter((item, i) => {
      if (!item.place) return false
      const previous = around.slice(0, i).findLast((earlier) => earlier.place)
      return item.place !== (previous?.place ?? aroundOpening.place)
    })
    .map((item) => item.id),
)

// The Muse lane is the hero demo’s answer, told faster: same steps, same sources.
export const museSteps: Step[] = [
  { label: "Checking what Tom can open", done: "1,284 of 1,902 sources", ms: 600 },
  {
    label: "Reading Linear, Slack and meeting notes",
    done: "46 messages · 3 tickets · 2 transcripts",
    tools: ["linear", "slack", "googlemeet"],
    ms: 1500,
  },
  { label: "Tracing how the date changed", done: "Sep 30 → Oct 14, decided Sep 11", ms: 900 },
  {
    label: "Checking the board deck",
    done: "last edited Aug 28, before the change",
    tools: ["googleslides"],
    ms: 900,
  },
]

export const museAnswer: Block[] = [
  {
    kind: "p",
    runs: [
      "Atlas moved to ",
      { strong: "Oct 14" },
      " after payment retries failed the Sep 9 load test",
      { cite: 1 },
      ". Priya asked for two weeks to move retries onto the new queue",
      { cite: 2 },
      ", and the launch sync on Sep 11 agreed",
      { cite: 3 },
      ".",
    ],
  },
  {
    kind: "p",
    runs: ["The board deck predates all of this. Want me to leave Sofia a comment on slide 6?"],
  },
]

const [ticket, thread, sync] = atlasSources
export const museSources: DemoSource[] = [
  { ...ticket, icon: "linear" },
  { ...thread, icon: "slack" },
  { ...sync, icon: "googlemeet" },
]

// Derived schedule for the Muse lane.
const stepEnds = museSteps.reduce<number[]>((ends, step) => {
  ends.push((ends.at(-1) ?? STEPS_AT) + step.ms)
  return ends
}, [])
const STEPS_END = stepEnds.at(-1) ?? STEPS_AT
export const MUSE_WORKED_S = (STEPS_END - STEPS_AT) / 1000
const ANSWER_AT = STEPS_END + ANSWER_GAP
const ANSWER_CHARS = answerLength(museAnswer)
const ANSWER_END = ANSWER_AT + Math.round((ANSWER_CHARS / CHARS_PER_SECOND) * 1000)
const ACTION_AT = ANSWER_END + ACTION_GAP
/** Seconds from the question to the last word of Muse’s answer. */
export const MUSE_ANSWER_S = (ANSWER_END - ASK_AT) / 1000

const AROUND_ANSWERED_AT = around.at(-1)?.at ?? FAST_FORWARD_AT
const OUTCOME_AT = AROUND_ANSWERED_AT + OUTCOME_GAP
export const RACE_END = OUTCOME_AT + HOLD

/**
 * Real time → time of day. Real time until the fast-forward, then straight
 * lines between the moments things happen, so the afternoon passes quickly
 * while each reply still stays on screen long enough to read.
 */
const keyframes: [t: number, sim: number][] = [
  [ASK_AT, SIM_START],
  [FAST_FORWARD_AT, SIM_START + (FAST_FORWARD_AT - ASK_AT) / 1000],
  ...around.map((item): [number, number] => [item.at, item.sim]),
]

export function simAt(t: number): number {
  if (t <= ASK_AT) return SIM_START
  for (let i = 1; i < keyframes.length; i++) {
    const [t1, s1] = keyframes[i]
    if (t <= t1) {
      const [t0, s0] = keyframes[i - 1]
      return s0 + ((t - t0) / (t1 - t0)) * (s1 - s0)
    }
  }
  return SIM_END
}

export type RaceFrame = {
  sim: number
  fastForward: boolean
  asked: boolean
  around: {
    shown: number
    waiting: { on: string; since: number } | null
    interrupted: Person[]
    elapsed: number
    answered: boolean
    outcome: boolean
  }
  muse: {
    thinking: boolean
    steps: Status[]
    collapsed: boolean
    answerChars: number
    streaming: boolean
    answered: boolean
    action: boolean
    elapsed: number
  }
  done: boolean
}

function status(t: number, start: number, end: number): Status {
  if (t >= end) return "done"
  if (t >= start) return "active"
  return "pending"
}

export function raceAt(t: number): RaceFrame {
  const sim = simAt(t)
  const asked = t >= ASK_AT
  const shown = around.filter((item) => t >= item.at).length
  const last = shown > 0 ? around[shown - 1] : null
  const answered = t >= AROUND_ANSWERED_AT

  const waitingOn = !asked || answered ? undefined : last ? last.waitingOn : aroundOpening.waitingOn
  const since = last ? last.sim : SIM_START

  return {
    sim,
    fastForward: t >= FAST_FORWARD_AT && !answered,
    asked,
    around: {
      shown,
      waiting: waitingOn ? { on: waitingOn, since } : null,
      interrupted: around
        .slice(0, shown)
        .flatMap((item) => (item.interrupts && item.author ? [item.author] : [])),
      elapsed: Math.min(sim, SIM_END) - SIM_START,
      answered,
      outcome: t >= OUTCOME_AT,
    },
    muse: {
      thinking: t >= STEPS_AT,
      steps: stepEnds.map((end, i) => status(t, i === 0 ? STEPS_AT : stepEnds[i - 1], end)),
      collapsed: t >= ANSWER_AT,
      answerChars: Math.min(
        ANSWER_CHARS,
        Math.max(0, Math.floor(((t - ANSWER_AT) * CHARS_PER_SECOND) / 1000)),
      ),
      streaming: t >= ANSWER_AT && t < ANSWER_END,
      answered: t >= ANSWER_END,
      action: t >= ACTION_AT,
      elapsed: asked ? Math.min((t - ASK_AT) / 1000, MUSE_ANSWER_S) : 0,
    },
    done: t >= RACE_END,
  }
}

/** 10:12:04, or 12:47 once seconds stop meaning anything. */
export function formatClock(sim: number, seconds: boolean) {
  const whole = Math.floor(sim)
  const h = Math.floor(whole / 3600)
  const m = Math.floor((whole % 3600) / 60)
  const s = whole % 60
  const hm = `${h}:${String(m).padStart(2, "0")}`
  return seconds ? `${hm}:${String(s).padStart(2, "0")}` : hm
}

/** 5.4 s · 19 min · 4 h 28 min */
export function formatElapsed(seconds: number) {
  if (seconds < 60) return `${seconds.toFixed(1)} s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} min`
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}
