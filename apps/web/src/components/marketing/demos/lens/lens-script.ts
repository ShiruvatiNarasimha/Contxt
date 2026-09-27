// The permission check: one question about the Acme renewal, asked by different
// people in different places. For each reader Muse works out what they can open,
// checks every candidate source against every reader, and builds the answer only
// from what passed. Pure: check() is the rule, lensAt(t, answer) is the playback.
// Halcyon universe, Thursday Sep 24, 2026.
import { people, type Person } from "../../demo-data"
import type { Tool } from "../../live-demo/scenarios"
import type { Status } from "../../live-demo/timeline"

export type SourceKey = "deal" | "channel" | "leadership" | "ticket"

export type LensSource = {
  key: SourceKey
  tool: Tool
  title: string
  /** Who the source is shared with, in the tool it came from. */
  audience: string
  openTo: Person[]
}

export const question = "What’s the plan for the Acme renewal?"

export const sources: LensSource[] = [
  {
    key: "deal",
    tool: "hubspot",
    title: "Acme — FY27 renewal",
    audience: "Sales team",
    openTo: [people.tom, people.marcus, people.sofia],
  },
  {
    key: "channel",
    tool: "slack",
    title: "#deal-acme · order form v3",
    audience: "#deal-acme",
    openTo: [people.tom, people.marcus, people.dana],
  },
  {
    key: "leadership",
    tool: "slack",
    title: "#leadership · discount ceiling",
    audience: "Leadership",
    openTo: [people.tom, people.sofia],
  },
  {
    key: "ticket",
    tool: "linear",
    title: "SUP-481 · CSV exports time out",
    audience: "Everyone at Halcyon",
    openTo: Object.values(people),
  },
]

export type Place = "dm" | "channel"

export const channelMembers: Person[] = [people.tom, people.marcus, people.dana]
export const askers: Person[] = [people.tom, people.marcus, people.sam]

export type Run = string | { src: SourceKey }

const dmAnswers = new Map<Person, Run[]>([
  [
    people.tom,
    [
      "Renew by Oct 30 with SSO at the Team price",
      { src: "deal" },
      ", as Marcus offered on Jun 12; order form v3 reflects it",
      { src: "channel" },
      ". Leadership approved up to 12% off for a two-year term, no further",
      { src: "leadership" },
      ". One risk: their CSV export ticket is still open",
      { src: "ticket" },
      ".",
    ],
  ],
  [
    people.marcus,
    [
      "Renew by Oct 30 with SSO at the Team price",
      { src: "deal" },
      ", as you offered on Jun 12; order form v3 reflects it",
      { src: "channel" },
      ". One risk: their CSV export ticket is still open",
      { src: "ticket" },
      ".",
    ],
  ],
  [
    people.sam,
    [
      "The only thing I can find about Acme is an open support ticket: CSV exports time out on large accounts",
      { src: "ticket" },
      ".",
    ],
  ],
])

// In a channel everyone reads the same answer, so it’s the same whoever asks.
export const channelAnswer: Run[] = [
  "Order form v3 has Acme renewing by Oct 30, with SSO at the Team price",
  { src: "channel" },
  ". One risk: their CSV export ticket is still open",
  { src: "ticket" },
  ". Anything not everyone here can open is left out.",
]

export function canAsk(place: Place, asker: Person) {
  return place === "dm" || channelMembers.includes(asker)
}

/** Everyone who will read the answer. */
export function readersOf(place: Place, asker: Person): Person[] {
  return place === "dm" ? [asker] : channelMembers
}

/** The groups a person belongs to, as the tools themselves define them. */
export function groupsOf(person: Person) {
  return sources.filter((s) => s.openTo.includes(person)).map((s) => s.audience)
}

export type Verdict = { key: SourceKey; open: boolean; blocked: string[] }

/** The rule: a source may be used only if every reader can open it. */
export function check(readers: Person[]): Verdict[] {
  return sources.map((s) => {
    const blocked = readers.filter((r) => !s.openTo.includes(r)).map((r) => r.name.split(" ")[0])
    return { key: s.key, open: blocked.length === 0, blocked }
  })
}

export function answerOf(place: Place, asker: Person): Run[] {
  return place === "channel" ? channelAnswer : (dmAnswers.get(asker) ?? [])
}

/** Citation numbers in order of first use, as the real answer numbers them. */
export function citeNumbers(answer: Run[]) {
  const used = answer.flatMap((run) => (typeof run === "string" ? [] : [run.src]))
  return new Map([...new Set(used)].map((key, i) => [key, i + 1]))
}

export function answerLength(answer: Run[]) {
  return answer.reduce((n, run) => n + (typeof run === "string" ? run.length : 0), 0)
}

// Real milliseconds after a question is asked.
const READERS_AT = 150
const CHECK_AT = 700
export const CHECK_MS = 380
const ANSWER_AT = CHECK_AT + sources.length * CHECK_MS + 250
const CPS = 190
const HOLD = 300

export function lensEnd(answer: Run[]) {
  return ANSWER_AT + Math.round((answerLength(answer) / CPS) * 1000) + HOLD
}

export function lensAt(t: number, answer: Run[]) {
  const end = lensEnd(answer)
  const stage = (start: number, stop: number): Status =>
    t >= stop ? "done" : t >= start ? "active" : "pending"
  return {
    stages: [
      stage(READERS_AT, CHECK_AT),
      stage(CHECK_AT, ANSWER_AT),
      stage(ANSWER_AT, end - HOLD),
    ] as Status[],
    /** Sources with a verdict on screen, in order; the next one is being checked. */
    checked: t < CHECK_AT ? 0 : Math.min(sources.length, Math.floor((t - CHECK_AT) / CHECK_MS)),
    answerChars: Math.min(
      answerLength(answer),
      Math.max(0, Math.floor(((t - ANSWER_AT) * CPS) / 1000)),
    ),
    streaming: t >= ANSWER_AT && t < end - HOLD,
    done: t >= end,
  }
}
