// The memory engine: what Muse does before anyone asks. Five moments in the life of Atlas,
// each read once, linked to what it mentions, turned into dated facts and
// reconciled with what Muse already knew.
//
// The figure is a pure function of time: memoryAt(t) says which moment is being
// read, how far each stage has got, and what the memory looks like so far. All of
// it follows the Halcyon universe (../../demo-data.ts): Aug 4 and Sep 9–14, 2026.
import { people, type Person } from "../../demo-data"
import type { Tool } from "../../live-demo/scenarios"
import type { Status } from "../../live-demo/timeline"

export type EntityKind = "project" | "person" | "date" | "customer" | "topic" | "ticket"

/** Plain text, or a span Muse recognises as something it keeps track of. */
export type Span = string | { text: string; kind: EntityKind; entity: string }

export type FactStatus = "decided" | "proposed" | "open" | "done"

export type Fact = {
  subject: string
  predicate: string
  value: string
  status: FactStatus
  /** Verbatim from the source: facts without evidence in the text are dropped. */
  evidence: string
}

export type Note = {
  kind: "new" | "link" | "risk" | "hold" | "supersede" | "conflict" | "done"
  text: string
  /** A value this note retires, drawn struck through. */
  struck?: string
}

export type Moment = {
  id: string
  tool: Tool
  /** Short name for the list of incoming moments. */
  label: string
  source: string
  when: string
  /** Short date for the timeline. */
  date: string
  author: Person
  /** Who can open the source, and so who can ever see what Muse learns from it. */
  audience: string
  text: Span[]
  facts: Fact[]
  notes: Note[]
  timeline: string
}

export const moments: Moment[] = [
  {
    id: "kickoff",
    tool: "googlemeet",
    label: "Kickoff meeting",
    source: "Atlas kickoff · transcript 09:40",
    when: "Tue, Aug 4",
    date: "Aug 4",
    author: people.sofia,
    audience: "6 attendees",
    text: [
      "Sofia: “So we’re agreed. ",
      { text: "Atlas", kind: "project", entity: "Atlas" },
      " launches ",
      { text: "Sep 30", kind: "date", entity: "Sep 30" },
      ", ",
      { text: "Priya", kind: "person", entity: "Priya Raman" },
      " owns it, and ",
      { text: "Acme", kind: "customer", entity: "Acme" },
      " and ",
      { text: "Pellam", kind: "customer", entity: "Pellam" },
      " get it first.”",
    ],
    facts: [
      {
        subject: "Atlas",
        predicate: "launch date",
        value: "Sep 30",
        status: "decided",
        evidence: "Atlas launches Sep 30",
      },
      {
        subject: "Atlas",
        predicate: "owner",
        value: "Priya Raman",
        status: "decided",
        evidence: "Priya owns it",
      },
    ],
    notes: [{ kind: "new", text: "First time Atlas has a launch date. Nothing to reconcile." }],
    timeline: "Kickoff. Launch set for Sep 30.",
  },
  {
    id: "load-test",
    tool: "linear",
    label: "ATL-212 · load test",
    source: "ATL-212 · Retries fail above 2k rps",
    when: "Wed, Sep 9",
    date: "Sep 9",
    author: people.priya,
    audience: "Payments team",
    text: [
      "Load test at 2,000 rps: p95 retry latency 9.4 s, 3.1% of ",
      { text: "payment retries", kind: "topic", entity: "Payment retries" },
      " dropped. Not safe to launch on the current queue. ",
      { text: "ATL-212", kind: "ticket", entity: "Atlas · ticket" },
    ],
    facts: [
      {
        subject: "Atlas",
        predicate: "risk",
        value: "Retries fail the load test",
        status: "open",
        evidence: "Not safe to launch on the current queue",
      },
    ],
    notes: [
      { kind: "link", text: "Linked to Atlas by its ATL- prefix." },
      { kind: "risk", text: "Puts the Sep 30 launch at risk." },
    ],
    timeline: "Retries fail the load test above 2k rps.",
  },
  {
    id: "proposal",
    tool: "slack",
    label: "#eng-atlas",
    source: "#eng-atlas",
    when: "Thu, Sep 10",
    date: "Sep 10",
    author: people.priya,
    audience: "#eng-atlas · 9 members",
    text: [
      "Proposal: we move ",
      { text: "retries", kind: "topic", entity: "Payment retries" },
      " onto the new queue before launch. ",
      { text: "Two weeks", kind: "date", entity: "Sep 30 + 2 weeks" },
      ", including a second load test. I’d rather slip than ship this.",
    ],
    facts: [
      {
        subject: "Atlas",
        predicate: "launch date",
        value: "Oct 14",
        status: "proposed",
        evidence: "Two weeks, including a second load test",
      },
    ],
    notes: [
      {
        kind: "hold",
        text: "A proposal, not a decision. Sep 30 stays current until someone decides.",
      },
    ],
    timeline: "Priya proposes two more weeks.",
  },
  {
    id: "decision",
    tool: "googlemeet",
    label: "Launch sync",
    source: "Launch sync · transcript 14:32",
    when: "Fri, Sep 11",
    date: "Sep 11",
    author: people.sofia,
    audience: "6 attendees",
    text: [
      "Sofia: “Okay — ",
      { text: "Oct 14", kind: "date", entity: "Oct 14" },
      ". ",
      { text: "Dana", kind: "person", entity: "Dana Whitfield" },
      ", can you own the note to customers? Keep it short and specific.”",
    ],
    facts: [
      {
        subject: "Atlas",
        predicate: "launch date",
        value: "Oct 14",
        status: "decided",
        evidence: "Okay — Oct 14",
      },
      {
        subject: "Dana",
        predicate: "promised",
        value: "Note to customers",
        status: "open",
        evidence: "can you own the note to customers?",
      },
    ],
    notes: [
      { kind: "supersede", text: "Replaces the kickoff date, set Aug 4.", struck: "Sep 30" },
      {
        kind: "conflict",
        text: "The Q3 board update, slide 6, still says Sep 30. Flagged to its owner, Sofia.",
      },
    ],
    timeline: "Launch moved to Oct 14.",
  },
  {
    id: "note-sent",
    tool: "slack",
    label: "#launch-atlas",
    source: "#launch-atlas",
    when: "Mon, Sep 14",
    date: "Sep 14",
    author: people.dana,
    audience: "#launch-atlas · 18 members",
    text: [
      "Customer note is out to ",
      { text: "Acme", kind: "customer", entity: "Acme" },
      ", ",
      { text: "Pellam", kind: "customer", entity: "Pellam" },
      " and ",
      { text: "Orbit Freight", kind: "customer", entity: "Orbit Freight" },
      ". Replies so far are calm.",
    ],
    facts: [
      {
        subject: "Dana",
        predicate: "note to customers",
        value: "Sent",
        status: "done",
        evidence: "Customer note is out",
      },
    ],
    notes: [{ kind: "done", text: "Closes the promise Dana made on Sep 11." }],
    timeline: "Customer note sent.",
  },
]

export type StageKey = "read" | "link" | "extract" | "reconcile" | "remember"

export const STAGES: { key: StageKey; title: string }[] = [
  { key: "read", title: "Read" },
  { key: "link", title: "Link" },
  { key: "extract", title: "Extract" },
  { key: "reconcile", title: "Reconcile" },
  { key: "remember", title: "Remember" },
]

// Milliseconds each stage takes on screen, for every moment.
const STAGE_MS: Record<StageKey, number> = {
  read: 600,
  link: 1100,
  extract: 1000,
  reconcile: 1000,
  remember: 700,
}
const GAP = 500
const LEAD_IN = 300

export const MOMENT_MS = STAGES.reduce((sum, stage) => sum + STAGE_MS[stage.key], 0)
const SLOT = MOMENT_MS + GAP

export function momentStart(i: number) {
  return LEAD_IN + i * SLOT
}

/** When moment `i` has been fully read and remembered. */
export function momentEnd(i: number) {
  return momentStart(i) + MOMENT_MS
}

export const MEMORY_END = momentEnd(moments.length - 1) + 400

export function entityCount(m: Moment) {
  return m.text.filter((span) => typeof span !== "string").length
}

export type MemoryFrame = {
  /** The moment on screen in the middle column. */
  active: number
  moments: Status[]
  stages: Status[]
  /** How many of the active moment’s entities, facts and notes are showing. */
  entities: number
  facts: number
  notes: number
  /** How many moments have made it into memory. */
  remembered: number
  done: boolean
}

function portion(t: number, start: number, ms: number, count: number) {
  if (count === 0) return 0
  if (t < start) return 0
  // Items land evenly through the stage; the first one right as it starts.
  return Math.min(count, Math.floor(((t - start) / ms) * count) + 1)
}

export function memoryAt(t: number): MemoryFrame {
  const n = moments.length
  let active = 0
  for (let i = 0; i < n; i++) if (t >= momentStart(i)) active = i

  const start = momentStart(active)
  const stageStarts: number[] = []
  let cursor = start
  for (const stage of STAGES) {
    stageStarts.push(cursor)
    cursor += STAGE_MS[stage.key]
  }
  const stageAt = (key: StageKey) => stageStarts[STAGES.findIndex((s) => s.key === key)]

  const moment = moments[active]
  const stages: Status[] = STAGES.map((stage, i) => {
    const s = stageStarts[i]
    const e = s + STAGE_MS[stage.key]
    if (t >= e) return "done"
    if (t >= s) return "active"
    return "pending"
  })

  return {
    active,
    moments: moments.map((_, i) =>
      t >= momentEnd(i) ? "done" : t >= momentStart(i) ? "active" : "pending",
    ),
    stages,
    entities: portion(t, stageAt("link"), STAGE_MS.link, entityCount(moment)),
    facts: portion(t, stageAt("extract"), STAGE_MS.extract, moment.facts.length),
    notes: portion(t, stageAt("reconcile"), STAGE_MS.reconcile, moment.notes.length),
    remembered: moments.filter((_, i) => t >= momentStart(i) + MOMENT_MS - STAGE_MS.remember)
      .length,
    done: t >= MEMORY_END,
  }
}

/** What Muse knows about Atlas once the first `count` moments are in memory. */
export function atlasAfter(count: number) {
  const known = moments.slice(0, count)
  const facts = known.flatMap((m) => m.facts)
  const latest = (predicate: string, status?: FactStatus) =>
    facts.findLast((f) => f.predicate === predicate && (!status || f.status === status))

  const launch = latest("launch date", "decided")
  const proposed = latest("launch date", "proposed")
  const superseded = facts.filter(
    (f) => f.predicate === "launch date" && f.status === "decided" && f !== launch,
  )
  const promise = facts.findLast((f) => f.subject === "Dana")

  return {
    owner: latest("owner")?.value,
    launch: launch?.value,
    was: superseded.at(-1)?.value,
    /** A newer proposal that hasn’t been decided yet. */
    proposed: proposed && proposed.value !== launch?.value ? proposed.value : undefined,
    risk: latest("risk")?.value,
    promise: promise
      ? { text: "Dana: note to customers", done: promise.status === "done" }
      : undefined,
    conflict: known.some((m) => m.notes.some((n) => n.kind === "conflict"))
      ? "Board deck, slide 6: still Sep 30"
      : undefined,
    timeline: known.map((m) => ({ id: m.id, date: m.date, text: m.timeline })),
    sources: count,
  }
}

export type Atlas = ReturnType<typeof atlasAfter>
