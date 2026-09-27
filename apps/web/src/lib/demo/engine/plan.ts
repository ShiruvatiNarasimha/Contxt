// Turns a question into a complete answer plan: which sources may be used, the steps
// and inspector stages, the cited blocks, the proposed action and the follow-ups.
// Pure and deterministic; the route handler paces the result into an event stream.
//
// Order of preference: a verified answer, then a dynamic intent (catch-up, time
// travel, experts, promises, decisions, today), then a scripted scenario, then plain
// retrieval. Every path goes through `usable()`, which is the audience rule.
import {
  audiences,
  canOpen,
  describeAcl,
  openToAll,
  readersFor,
  shareOpen,
  type AudienceId,
} from "../access"
import { modeFor, route } from "../actions"
import { candidates, DEFAULT_BRIEF_SETTINGS, selectBrief } from "../briefs"
import { docById, docs, fillMe, type Doc } from "../corpus"
import { commitments, decisions, entityById, verifiedAnswers, type Entity } from "../knowledge"
import { firstName, type Member, type PersonId } from "../people"
import { appConnector, appName, type AppId, type ConnectorId } from "../providers"
import { DEMO_TODAY, fmtDate, fmtDay, weekdayLong } from "../time"
import { entitiesIn, mentions, search } from "./retrieve"
import { scenarios, type BlockSpec, type RunSpec, type Scenario, type StepSpec } from "./scenarios"
import { capitalize, firstSentence, hash, rawTokens, tokens } from "./text"
import type {
  AccessView,
  ActionView,
  Block,
  InspectorLine,
  ReaderView,
  SourceCard,
  StageView,
  StepView,
  VerifiedView,
} from "./types"

export type PlanContext = {
  question: string
  /** Whose access the answer uses: the signed-in person, or the person an admin previews. */
  asker: PersonId
  /** The signed-in person. */
  viewer: PersonId
  audience: AudienceId
  connected: ConnectorId[]
  people: Record<PersonId, Member>
  workspaceName: string
  sessionVerified?: {
    id: string
    question: string
    answer: string
    sources: string[]
    owner: PersonId
    verified: string
    expires: string
  }[]
}

export type AnswerPlan = {
  title: string
  audience: AudienceId
  asker: ReaderView
  readers: ReaderView[]
  audienceLabel: string
  preview: boolean
  steps: StepView[]
  stages: StageView[]
  blocks: Block[]
  sources: SourceCard[]
  action?: ActionView
  followups: string[]
  abstained: boolean
  summary: string
  access: AccessView
  verified?: VerifiedView
  note?: string
  /** Tools the question usually draws on that aren’t connected. */
  missing: ConnectorId[]
}

type Draft = {
  title: string
  intent: string
  entity?: string
  window?: string
  pool: number
  search: [number, number, number]
  steps: StepSpec[]
  blocks: BlockSpec[]
  consider?: string[]
  writeNote?: { text: string; requires?: string[] }
  action?: Scenario["action"]
  followups: string[]
  apps: AppId[]
  verified?: VerifiedView
  /** Search is skipped when a verified answer matched. */
  skippedSearch?: string
  /** Say plainly that nothing was found instead of offering the closest documents. */
  noFallback?: boolean
}

const NUMBER_WORDS = [
  "No things",
  "One thing",
  "Two things",
  "Three things",
  "Four things",
  "Five things",
  "Six things",
]

function reader(people: Record<PersonId, Member>, id: PersonId): ReaderView {
  const p = people[id]
  return { id, name: p.name, initials: p.initials, tone: p.tone, company: p.company }
}

function fmt(n: number) {
  return n.toLocaleString("en-US")
}

function citesOf(block: BlockSpec) {
  return block.runs.flatMap((r) => (typeof r === "object" && "cite" in r ? [r.cite] : []))
}

function shortTitle(doc: Doc) {
  // "ATL-212 · Retries fail above 2k rps" → keep; "#eng-atlas · retries proposal" → keep.
  return doc.title.length > 64 ? `${doc.title.slice(0, 61)}…` : doc.title
}

export function buildPlan(ctx: PlanContext): AnswerPlan {
  const { people, asker, viewer, audience } = ctx
  const connected = new Set(ctx.connected)
  const readerIds = readersFor(audience, asker)
  const readers = readerIds.map((id) => reader(people, id))
  const preview = asker !== viewer
  const askerName = firstName(people[asker].name)
  const askerWord = preview ? askerName : "you"
  const audienceLabel =
    audience === "dm" ? (preview ? `${askerName} only` : "Only you") : audiences[audience].label

  const usable = (id: string) => {
    const doc = docById[id]
    if (!doc) return false
    if (!connected.has(appConnector[doc.app])) return false
    return openToAll(readerIds, doc.acl)
  }

  const primary =
    matchVerified(ctx, usable) ??
    matchTimeTravel(ctx, usable) ??
    matchCatchUp(ctx, usable) ??
    matchPerson(ctx, usable) ??
    matchExpert(ctx, usable) ??
    matchPromises(ctx, usable, askerWord) ??
    matchDecisions(ctx, usable) ??
    matchToday(ctx, usable, preview) ??
    matchScenario(ctx)

  // ── Blocks, with the audience rule applied sentence by sentence ────────────
  const evalBlock = (block: BlockSpec): BlockSpec | null => {
    const ids = [...citesOf(block), ...(block.requires ?? [])]
    if (ids.every(usable)) return block
    for (const alt of block.alt ?? []) {
      const kept = evalBlock(alt)
      if (kept) return kept
    }
    return null
  }

  const evaluate = (d: Draft) => {
    let dropped = 0
    const kept: BlockSpec[] = []
    for (const block of d.blocks) {
      if (citesOf(block).length === 0) {
        kept.push(block)
        continue
      }
      const k = evalBlock(block)
      if (k) kept.push(k)
      else dropped++
    }
    const cited = kept.filter((b) => citesOf(b).length > 0)
    const finalSpecs = cited.length
      ? kept.filter((b) => citesOf(b).length > 0 || (b.requires ?? []).every(usable))
      : []
    return { finalSpecs, dropped }
  }

  let draft = primary ?? fallback(ctx, usable)
  let evaluated = evaluate(draft)
  // A known question that can’t be answered as written — a tool isn’t connected, or not
  // every reader can open the usual sources — is still searched, over what is there.
  if (primary && evaluated.finalSpecs.length === 0 && !primary.noFallback) {
    const searched = fallback(ctx, usable, primary)
    const second = evaluate(searched)
    if (second.finalSpecs.length) {
      draft = searched
      evaluated = second
    }
  }
  const { finalSpecs, dropped } = evaluated
  const listCount = finalSpecs.filter((b) => b.kind === "li").length

  const numbers = new Map<string, number>()
  for (const b of finalSpecs)
    for (const id of citesOf(b)) if (!numbers.has(id)) numbers.set(id, numbers.size + 1)

  const meName = people.tom.name
  const toRuns = (b: BlockSpec) =>
    b.runs.map((r: RunSpec) => {
      if (typeof r === "string") {
        const text = b.count
          ? r
              .replace("{Count}", NUMBER_WORDS[listCount] ?? `${listCount} things`)
              .replace("{count}", (NUMBER_WORDS[listCount] ?? `${listCount} things`).toLowerCase())
          : r
        return { t: fillMe(text, meName) }
      }
      if ("strong" in r) return { strong: fillMe(r.strong, meName) }
      return { cite: numbers.get(r.cite) ?? 0 }
    })

  let blocks: Block[] = finalSpecs.map((b) => ({ kind: b.kind, runs: toRuns(b) }))
  const abstained = blocks.length === 0

  const missingConnectors = [...new Set(draft.apps.map((a) => appConnector[a]))].filter(
    (c) => !connected.has(c),
  )
  const missingNames = [
    ...new Set(draft.apps.filter((a) => !connected.has(appConnector[a])).map((a) => appName[a])),
  ]
  const note = missingConnectors.length
    ? `${listNames(missingNames)} ${missingNames.length === 1 ? "isn’t" : "aren’t"} connected, so ${missingNames.length === 1 ? "it wasn’t" : "they weren’t"} searched.`
    : undefined

  if (abstained) {
    const where =
      audience === "dm"
        ? preview
          ? `anything ${askerName} can open`
          : "anything you can open"
        : `anything everyone in ${audienceLabel} can open`
    blocks = [{ kind: "p", runs: [{ t: `I couldn’t find that in ${where}.` }] }]
    if (audience === "dm") {
      blocks.push({
        kind: "p",
        runs: [
          {
            t: preview
              ? `If ${askerName} should be able to see it, check their access in the source tool.`
              : "If you think you should be able to see it, a workspace admin can check your access.",
          },
        ],
      })
    }
  }

  // ── Sources ─────────────────────────────────────────────────────────────────
  const sources: SourceCard[] = [...numbers.entries()].map(([id, n]) => {
    const doc = docById[id]
    return {
      n,
      id,
      app: doc.app,
      title: fillMe(doc.title, meName),
      location: fillMe(doc.location, meName),
      date: doc.date,
      author: people[doc.author]?.name ?? doc.author,
      quote: fillMe(doc.quote, meName),
      url: doc.url,
      audience: describeAcl(doc.acl, ctx.workspaceName),
      status: doc.status,
    }
  })

  // ── Steps ───────────────────────────────────────────────────────────────────
  const seen = new Set<string>()
  const visibleSteps = draft.steps.filter((s) => {
    if (s.needs && !s.needs.some(usable)) return false
    if (seen.has(s.label)) return false
    seen.add(s.label)
    return true
  })
  const pool = draft.pool
  const minShare = Math.min(...readerIds.map((id) => shareOpen(id)))
  const openHere = Math.round(pool * (audience === "dm" ? shareOpen(asker) : minShare * 0.86))
  const accessStep: StepView =
    audience === "dm"
      ? {
          label: `Checking what ${askerWord} can open`,
          done: `${fmt(openHere)} of ${fmt(pool)} sources`,
          ms: 600,
        }
      : {
          label: `Checking what all ${readerIds.length} people in ${audienceLabel} can open`,
          done: `${fmt(openHere)} of ${fmt(pool)} sources open to everyone`,
          ms: 650,
        }
  // Access is checked before anything is read: right after understanding the question,
  // or first when the steps start straight away with reading.
  const lead = visibleSteps[0]?.label.startsWith("Understanding") ? 1 : 0
  const steps: StepView[] = [
    ...visibleSteps.slice(0, lead).map(toStep),
    accessStep,
    ...visibleSteps.slice(lead).map(toStep),
  ]
  if (abstained && steps.length < 3) {
    steps.push({
      label: "Searching what’s open",
      done: "nothing matches",
      apps: draft.apps.slice(0, 3),
      ms: 900,
    })
  }

  // ── Inspector stages ────────────────────────────────────────────────────────
  const h = hash(ctx.question + asker + audience)
  const rankLines: InspectorLine[] = []
  const citedIds = [...numbers.keys()]
  citedIds.forEach((id, i) => {
    const doc = docById[id]
    rankLines.push({
      kind: "score",
      label: shortRank(doc),
      app: doc.app,
      score: Math.max(0.71, 0.96 - i * 0.03 - ((h >> i) & 3) * 0.01),
      used: true,
    })
  })
  for (const [i, id] of (draft.consider ?? [])
    .filter(usable)
    .filter((id) => !numbers.has(id))
    .slice(0, 2)
    .entries()) {
    const doc = docById[id]
    rankLines.push({
      kind: "score",
      label: shortRank(doc),
      app: doc.app,
      score: 0.62 - i * 0.07,
      used: false,
    })
  }

  const excluded = preview
    ? allCandidateIds(draft)
        .filter((id) => docById[id] && !usable(id) && canOpen(viewer, docById[id].acl))
        .map((id) => ({
          title: fillMe(docById[id].title, meName),
          app: docById[id].app,
          why: whyHidden(docById[id], readerIds, people),
        }))
    : []

  const accessLines: InspectorLine[] =
    audience === "dm"
      ? [
          {
            kind: "kv",
            k: `${capitalize(askerWord)} can open`,
            v: `${fmt(openHere)} of ${fmt(pool)}`,
          },
          { kind: "note", text: "Filtered inside the search, before anything is read." },
        ]
      : [
          {
            kind: "kv",
            k: "Readers",
            v: `${readerIds.length} people${audiences[audience].external ? `, ${audiences[audience].external} outside ${ctx.workspaceName}` : ""}`,
          },
          { kind: "kv", k: "Open to all", v: `${fmt(openHere)} of ${fmt(pool)}` },
          { kind: "note", text: "A source is used only if every reader can open it." },
        ]
  if (excluded.length) {
    accessLines.push({
      kind: "note",
      tone: "signal",
      text: `Hidden from ${askerName}: ${excluded
        .slice(0, 2)
        .map((e) => `“${e.title}”`)
        .join(
          " and ",
        )}${excluded.length > 2 ? ` and ${excluded.length - 2} more` : ""}. You see this because you’re previewing.`,
    })
  }

  const [sem, key, graph] = draft.search
  const candidatesN = Math.max(
    citedIds.length + (draft.consider?.length ?? 0),
    Math.round((sem + key + graph) / 5),
  )
  const searchLines: InspectorLine[] = draft.skippedSearch
    ? [{ kind: "note", text: draft.skippedSearch, tone: "ok" }]
    : abstained
      ? [
          {
            kind: "count",
            items: [
              { label: "Semantic", n: 0 },
              { label: "Keyword", n: 0 },
              { label: "Graph", n: 0 },
            ],
            result: `0 candidates ${askerWord} can open`,
          },
        ]
      : [
          {
            kind: "count",
            items: [
              { label: "Semantic", n: sem },
              { label: "Keyword", n: key },
              { label: "Graph", n: graph },
            ],
            result: `${candidatesN} candidates`,
          },
        ]

  const writeLines: InspectorLine[] = abstained
    ? [
        {
          kind: "note",
          tone: "ok",
          text: preview
            ? `Abstained. ${askerName} is never told what exists outside their access.`
            : "Abstained rather than guess. Nothing outside your access is mentioned.",
        },
      ]
    : [
        { kind: "kv", k: "Sources used", v: String(sources.length) },
        {
          kind: "kv",
          k: "Claims cited",
          v: `${finalSpecs.filter((b) => citesOf(b).length).length} of ${finalSpecs.filter((b) => citesOf(b).length).length}`,
        },
      ]
  if (!abstained && draft.writeNote && (draft.writeNote.requires ?? []).every(usable)) {
    writeLines.push({ kind: "note", text: draft.writeNote.text, tone: "muted" })
  }
  if (!abstained && dropped > 0 && audience !== "dm") {
    writeLines.push({
      kind: "note",
      tone: "signal",
      text: `${dropped} point${dropped === 1 ? "" : "s"} left out: not everyone here can open ${dropped === 1 ? "its" : "their"} sources.`,
    })
  }

  // ── Action ──────────────────────────────────────────────────────────────────
  let action: ActionView | undefined
  if (!abstained && draft.action && draft.action.requires.every(usable)) {
    const a = draft.action
    const r = route(
      { origin: "person", recipientFrom: "people", external: a.external, kind: a.kind },
      modeFor(a.kind),
    )
    action = {
      id: a.id,
      kind: a.kind,
      app: a.app,
      title: a.title,
      target: a.target,
      preview: a.preview,
      approve: a.approve,
      done: "",
      external: a.external,
      key: `act_${(h % 0xffff).toString(16).toUpperCase().padStart(4, "0")}`,
      reasons: r.reasons,
      verdict: r.verdict,
    }
  }
  const actLines: InspectorLine[] = action
    ? [
        {
          kind: "note",
          text: `Proposed: ${action.title.charAt(0).toLowerCase()}${action.title.slice(1)}.`,
        },
        action.verdict === "automatic"
          ? { kind: "note", text: "Runs automatically: a workspace rule allows it.", tone: "muted" }
          : {
              kind: "note",
              text: preview
                ? `Nothing runs until ${askerName} approves.`
                : "Nothing runs until you approve.",
              tone: "signal",
            },
      ]
    : [{ kind: "note", text: "No action needed.", tone: "muted" }]

  const understandLines: InspectorLine[] = [{ kind: "kv", k: "Intent", v: draft.intent }]
  if (draft.entity) understandLines.push({ kind: "kv", k: "Entity", v: draft.entity })
  if (draft.window) understandLines.push({ kind: "kv", k: "Window", v: draft.window })

  const stages: StageView[] = [
    { key: "understand", ms: 60 + (h % 36), lines: understandLines },
    { key: "access", ms: 10 + (h % 7), lines: accessLines },
    { key: "search", ms: draft.skippedSearch ? 4 : 150 + (h % 480), lines: searchLines },
    {
      key: "rank",
      ms: abstained || draft.skippedSearch ? 2 : 100 + (h % 150),
      lines:
        rankLines.length && !abstained
          ? rankLines
          : [{ kind: "note", text: "Nothing to rank.", tone: "muted" }],
    },
    { key: "write", ms: abstained ? 380 + (h % 90) : 1400 + (h % 900), lines: writeLines },
    { key: "act", ms: action ? 9 + (h % 4) : 0, lines: actLines },
  ]

  const access: AccessView = {
    readers,
    checks: citedIds.map((id) => {
      const doc = docById[id]
      return {
        title: fillMe(doc.title, meName),
        app: doc.app,
        n: numbers.get(id),
        open: readerIds.map((r) => canOpen(r, doc.acl)),
      }
    }),
    excluded,
  }

  const readCount = Math.max(sources.length, Math.round((sem + key + graph) * 0.53))
  const summary = abstained
    ? `searched ${fmt(openHere)} sources`
    : draft.verified
      ? "used a verified answer"
      : `read ${readCount} sources`

  return {
    title: draft.title,
    audience,
    asker: reader(people, asker),
    readers,
    audienceLabel,
    preview,
    steps,
    stages,
    blocks,
    sources,
    action,
    // A follow-up on an abstained answer could hint at what exists out of sight.
    followups: abstained ? [] : draft.followups,
    abstained,
    summary,
    access,
    verified: abstained ? undefined : draft.verified,
    note,
    missing: missingConnectors,
  }
}

function toStep(s: StepSpec): StepView {
  return { label: s.label, done: s.done, apps: s.apps, ms: s.ms }
}

function listNames(names: string[]) {
  if (names.length <= 1) return names.join("")
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
}

function shortRank(doc: Doc) {
  const t = doc.title.replace(" · transcript", "").replace(/ \(draft\)$/, "")
  return t.length > 34 ? `${t.slice(0, 32)}…` : t
}

function allCandidateIds(draft: Draft) {
  const ids = new Set<string>()
  const walk = (b: BlockSpec) => {
    for (const id of citesOf(b)) ids.add(id)
    for (const id of b.requires ?? []) ids.add(id)
    for (const alt of b.alt ?? []) walk(alt)
  }
  for (const b of draft.blocks) walk(b)
  for (const id of draft.consider ?? []) ids.add(id)
  return [...ids]
}

function whyHidden(doc: Doc, readers: PersonId[], people: Record<PersonId, Member>) {
  const blocked = readers.filter((r) => !canOpen(r, doc.acl))
  const names = blocked.slice(0, 2).map((r) => firstName(people[r].name))
  return `${describeAcl(doc.acl)} · not open to ${names.join(", ")}${blocked.length > 2 ? ` and ${blocked.length - 2} more` : ""}`
}

// ── Matchers ────────────────────────────────────────────────────────────────────

function matches(token: string, trigger: string) {
  // Short words must match exactly: “i” shouldn’t match “in”.
  if (trigger.length <= 2 || token.length <= 2) return token === trigger
  return token.startsWith(trigger) || (token.length >= 3 && trigger.startsWith(token))
}

function hasAny(words: string[], triggers: string[]) {
  return words.some((w) => triggers.some((t) => matches(w, t)))
}

function matchScenario(ctx: PlanContext): Draft | null {
  const words = rawTokens(ctx.question)
  let best: { s: Scenario; score: number } | null = null
  for (const s of scenarios) {
    if (!s.triggers.every((group) => hasAny(words, group))) continue
    const score =
      s.triggers.length * 10 +
      words.filter((w) => s.triggers.some((g) => g.some((t) => matches(w, t)))).length
    if (!best || score > best.score) best = { s, score }
  }
  if (!best) return null
  const s = best.s
  return {
    title: s.title,
    intent: s.intent,
    entity: s.entity,
    window: s.window,
    pool: s.pool,
    search: s.search,
    steps: s.steps,
    blocks: s.blocks,
    consider: s.consider,
    writeNote: s.writeNote,
    action: s.action,
    followups: s.followups,
    apps: [...new Set(s.steps.flatMap((st) => st.apps ?? []))],
    noFallback: s.noFallback,
  }
}

function jaccard(a: string[], b: string[]) {
  const A = new Set(a)
  const B = new Set(b)
  const inter = [...A].filter((x) => B.has(x)).length
  return inter / Math.max(1, new Set([...A, ...B]).size)
}

function matchVerified(ctx: PlanContext, usable: (id: string) => boolean): Draft | null {
  const q = tokens(ctx.question)
  const all = [...(ctx.sessionVerified ?? []), ...verifiedAnswers]
  let best: { v: (typeof all)[number]; score: number } | null = null
  for (const v of all) {
    const score = jaccard(q, tokens(v.question))
    if (score >= 0.5 && v.sources.every(usable) && (!best || score > best.score))
      best = { v, score }
  }
  if (!best) return null
  const { v, score } = best
  const owner = ctx.people[v.owner]?.name ?? v.owner
  const runs: RunSpec[] = [v.answer]
  for (const id of v.sources) runs.push({ cite: id })
  return {
    title: capitalize(v.question.replace(/\?$/, "")),
    intent: "look up a fact",
    window: "verified answers first",
    pool: 1204 + (hash(v.id) % 600),
    search: [0, 0, 0],
    steps: [
      { label: "Understanding the question", done: "matches a verified answer", ms: 500 },
      {
        label: "Checking the verified answer is still current",
        done: `verified by ${firstName(owner)}, ${fmtDay(v.verified)}`,
        ms: 600,
      },
    ],
    blocks: [{ kind: "p", runs }],
    followups: [],
    apps: v.sources.map((id) => docById[id]?.app).filter(Boolean) as AppId[],
    verified: {
      owner,
      verified: v.verified,
      expires: v.expires,
      served: "served" in v ? (v as { served: number }).served : 1,
    },
    skippedSearch: `Verified answer matched (${score.toFixed(2)}). Search skipped.`,
  }
}

const MONTHS: Record<string, string> = {
  jan: "01",
  feb: "02",
  mar: "03",
  apr: "04",
  may: "05",
  jun: "06",
  jul: "07",
  aug: "08",
  sep: "09",
  oct: "10",
  nov: "11",
  dec: "12",
}

function parseDate(question: string) {
  const m = question
    .toLowerCase()
    .match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b/)
  if (!m) return null
  return `2026-${MONTHS[m[1]]}-${m[2].padStart(2, "0")}`
}

function entityFor(question: string): Entity {
  return entitiesIn(question)[0] ?? entityById.atlas
}

function matchTimeTravel(ctx: PlanContext, usable: (id: string) => boolean): Draft | null {
  const words = rawTokens(ctx.question)
  const asOf = parseDate(ctx.question)
  if (!asOf || !hasAny(words, ["believ", "knew", "thought", "think", "as", "stood", "status"]))
    return null
  if (
    !hasAny(words, ["believ", "knew", "thought", "think", "stood"]) &&
    !/\bas of\b/i.test(ctx.question)
  )
    return null
  const entity = entityFor(ctx.question)
  const known = entity.facts.filter(
    (f) =>
      usable(f.source) &&
      docById[f.source].date.slice(0, 10) <= asOf &&
      f.from <= asOf &&
      (!f.to || f.to > asOf),
  )
  const seen = new Set<string>()
  const lines: BlockSpec[] = []
  for (const f of known) {
    const k = `${f.predicate}|${f.value}|${f.status}`
    if (seen.has(k)) continue
    seen.add(k)
    lines.push({
      kind: "li",
      runs: [
        { strong: `${f.predicate}: ` },
        f.status === "proposed" ? `${f.value} (proposed, not decided)` : f.value,
        { cite: f.source },
      ],
    })
  }
  const next = entity.facts
    .filter((f) => usable(f.source) && f.from > asOf && f.status !== "proposed")
    .sort((a, b) => a.from.localeCompare(b.from))[0]
  const blocks: BlockSpec[] = [
    {
      kind: "p",
      runs: [`On ${fmtDate(asOf)}, this is what we believed about ${entity.name}:`],
      connective: true,
    },
    ...lines,
  ]
  if (next) {
    blocks.push({
      kind: "p",
      runs: [
        `It changed on ${fmtDay(next.from)}: ${next.predicate.toLowerCase()} became `,
        { strong: next.value },
        { cite: next.source },
        ".",
      ],
    })
  }
  return {
    title: `${entity.name} as of ${fmtDay(asOf)}`,
    intent: "time travel",
    entity: `${entity.name} (${entity.kind})`,
    window: `up to ${fmtDay(asOf)}`,
    pool: 1902,
    search: [14, 9, 21],
    steps: [
      {
        label: "Understanding the question",
        done: `${entity.name} · as of ${fmtDay(asOf)}`,
        ms: 650,
      },
      {
        label: "Rewinding the facts to that day",
        done: `${lines.length} facts were true then`,
        ms: 1000,
      },
      {
        label: "Finding what changed after",
        done: next ? `${fmtDay(next.from)}: ${next.value}` : "nothing since",
        ms: 700,
      },
    ],
    blocks,
    followups: [
      `What changed on ${entity.name} since Monday?`,
      `Why did ${entity.name} slip to Oct 14?`,
    ],
    apps: [...new Set(known.map((f) => docById[f.source].app))],
  }
}

function matchCatchUp(ctx: PlanContext, usable: (id: string) => boolean): Draft | null {
  const words = rawTokens(ctx.question)
  if (!hasAny(words, ["chang", "new", "happen", "update", "catch", "miss"])) return null
  if (!hasAny(words, ["since", "week", "monday", "lately", "recent", "yesterday", "while"]))
    return null
  const entity = entityFor(ctx.question)
  const monday = "2026-09-21"
  const events = entity.timeline.filter(
    (e) => e.date >= monday && e.date <= DEMO_TODAY && usable(e.source),
  )
  const upcoming = entity.timeline.filter((e) => e.date > DEMO_TODAY && usable(e.source))
  const blocks: BlockSpec[] = [
    { kind: "p", runs: [`Since Monday, Sep 21, on ${entity.name}:`], connective: true },
    ...events.map<BlockSpec>((e) => ({
      kind: "li",
      runs: [{ strong: `${fmtDay(e.date)}.` }, ` ${e.text}`, { cite: e.source }, "."],
    })),
  ]
  if (upcoming.length) {
    blocks.push({
      kind: "p",
      runs: [
        "Coming up: ",
        upcoming
          .slice(0, 2)
          .map((e) => `${e.text.toLowerCase()} on ${fmtDate(e.date)}`)
          .join(", then "),
        { cite: upcoming[0].source },
        ".",
      ],
    })
  }
  return {
    title: `What changed on ${entity.name} since Monday`,
    intent: "catch up",
    entity: `${entity.name} (${entity.kind})`,
    window: "Mon, Sep 21 – today",
    pool: 1902,
    search: [22, 16, 31],
    steps: [
      { label: "Understanding the question", done: `${entity.name} · since Mon, Sep 21`, ms: 600 },
      {
        label: `Reading everything about ${entity.name} since Monday`,
        done: `${events.length} ${events.length === 1 ? "change" : "changes"} worth knowing`,
        apps: [...new Set(events.map((e) => docById[e.source].app))],
        ms: 1200,
      },
      { label: "Leaving out the noise", done: "14 routine messages skipped", ms: 600 },
    ],
    blocks,
    followups: [
      `Why did ${entity.name} slip to Oct 14?`,
      `What did we believe about ${entity.name} on Sep 10?`,
    ],
    apps: [...new Set(events.map((e) => docById[e.source].app))],
  }
}

function matchExpert(ctx: PlanContext, usable: (id: string) => boolean): Draft | null {
  const words = rawTokens(ctx.question)
  if (!words.includes("who")) return null
  if (!hasAny(words, ["know", "expert", "best", "ask", "own", "understand", "work", "help"]))
    return null
  const topic = ctx.question.replace(
    /\b(who|knows?|know|the|best|about|most|expert|owns?|understands?|works?|on|is|should|i|ask|can|help|with|me)\b/gi,
    " ",
  )
  const relevant = onTopic(ctx.question)
  const { hits } = search(topic, (d) => usable(d.id) && relevant(d), 12)
  const byPerson = new Map<PersonId, { score: number; docs: Doc[] }>()
  for (const h of hits) {
    const p = ctx.people[h.doc.author]
    if (!p || p.company) continue
    const cur = byPerson.get(h.doc.author) ?? { score: 0, docs: [] }
    cur.score += h.score
    cur.docs.push(h.doc)
    byPerson.set(h.doc.author, cur)
  }
  const ranked = [...byPerson.entries()].sort((a, b) => b[1].score - a[1].score).slice(0, 2)
  const topicLabel = tokens(topic).slice(0, 4).join(" ") || "that"
  const blocks: BlockSpec[] = ranked.map(([id, v], i) => {
    const p = ctx.people[id]
    const [a, b] = v.docs
    const runs: RunSpec[] = [
      { strong: p.name },
      i === 0
        ? ` (${p.role}) knows it best. Most recently: ${shortTitle(a)}`
        : ` (${p.role}) also works on it: ${shortTitle(a)}`,
      { cite: a.id },
    ]
    if (b && i === 0) runs.push(`, and ${shortTitle(b)}`, { cite: b.id })
    runs.push(".")
    return { kind: i === 0 ? "p" : "li", runs }
  })
  const asked = ctx.question.trim().replace(/[?.!]+$/, "")
  return {
    title: capitalize(asked.length > 60 ? `${asked.slice(0, 58)}…` : asked),
    intent: "find an expert",
    window: "last 6 months",
    pool: 1902,
    search: [26, 14, 38],
    steps: [
      { label: "Understanding the question", done: `people · ${topicLabel}`, ms: 600 },
      {
        label: "Finding who writes, ships and answers questions about it",
        done: `${byPerson.size} people`,
        apps: [...new Set(hits.slice(0, 4).map((h) => h.doc.app))],
        ms: 1200,
      },
      { label: "Weighing recent work over old", done: "ranked by the last 90 days", ms: 700 },
    ],
    blocks,
    followups: ranked[0]
      ? [`What is ${firstName(ctx.people[ranked[0][0]].name)} working on this week?`]
      : [],
    apps: [...new Set(hits.map((h) => h.doc.app))],
  }
}

function matchPerson(ctx: PlanContext, usable: (id: string) => boolean): Draft | null {
  const m = ctx.question.match(
    /\b(?:what(?:’s|'s| is| has)?)\s+([A-Za-zÀ-ÿ]+)\s+(?:been\s+)?(?:working on|doing|up to|shipping)\b/i,
  )
  if (!m) return null
  const first = m[1].toLowerCase()
  const entry = (Object.entries(ctx.people) as [PersonId, Member][]).find(
    ([, p]) => !p.company && p.name.split(" ")[0].toLowerCase() === first,
  )
  if (!entry) return null
  const [id, person] = entry
  const recent = docs
    .filter((d) => d.author === id && usable(d.id) && d.date.slice(0, 10) >= "2026-08-24")
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 4)
  const promises = commitments.filter(
    (c) => c.owner === id && c.status !== "done" && usable(c.source),
  )
  const blocks: BlockSpec[] = [
    {
      kind: "p",
      runs: [`${person.name.split(" ")[0]} (${person.role}), most recent first:`],
      connective: true,
    },
    ...recent.map<BlockSpec>((d) => ({
      kind: "li",
      runs: [
        { strong: `${fmtDay(d.date)}.` },
        ` ${shortTitle(d)} — ${firstSentence(d.quote)}`,
        { cite: d.id },
      ],
    })),
    ...promises.map<BlockSpec>((c) => ({
      kind: "p",
      runs: [
        `Open promise: ${c.text.charAt(0).toLowerCase()}${c.text.slice(1)}, due ${fmtDate(c.due)}`,
        { cite: c.source },
        ".",
      ],
    })),
  ]
  const apps = [...new Set(recent.map((d) => d.app))]
  return {
    title: `What ${person.name.split(" ")[0]} is working on`,
    intent: "someone’s recent work",
    entity: `${person.name} (person)`,
    window: "last 30 days",
    pool: 1902,
    search: [11, 7, 19],
    steps: [
      { label: "Understanding the question", done: `${person.name} · last 30 days`, ms: 600 },
      {
        label: `Reading what ${person.name.split(" ")[0]} wrote, shipped and promised`,
        done: `${recent.length} items · ${promises.length} open promises`,
        apps: apps.slice(0, 3),
        ms: 1100,
      },
    ],
    blocks,
    followups: [`Who knows the payment retry queue best?`],
    apps,
  }
}

function matchPromises(
  ctx: PlanContext,
  usable: (id: string) => boolean,
  askerWord: string,
): Draft | null {
  const words = rawTokens(ctx.question)
  if (!hasAny(words, ["promis", "commit", "owe", "hook"])) return null
  if (!hasAny(words, ["i", "my", "me", "mine"])) return null
  const mine = commitments.filter(
    (c) => c.owner === ctx.asker && c.status !== "done" && usable(c.source),
  )
  const owed = commitments.filter(
    (c) => c.to === ctx.asker && c.status !== "done" && usable(c.source),
  )
  const who = (id: PersonId | string) =>
    typeof id === "string" && id in ctx.people ? ctx.people[id as PersonId].name : String(id)
  const blocks: BlockSpec[] = [
    ...mine.map<BlockSpec>((c) => ({
      kind: "li",
      runs: [
        { strong: `${c.text}` },
        ` — for ${firstName(who(c.to))}, due ${fmtDate(c.due)}`,
        { cite: c.source },
        ".",
      ],
    })),
    ...owed.map<BlockSpec>((c) => ({
      kind: "li",
      runs: [
        { strong: `${firstName(who(c.owner))} owes ${askerWord === "you" ? "you" : askerWord}:` },
        ` ${c.text.charAt(0).toLowerCase()}${c.text.slice(1)}, due ${fmtDate(c.due)}`,
        { cite: c.source },
        ".",
      ],
    })),
  ]
  if (blocks.length)
    blocks.unshift({ kind: "p", runs: ["Open promises, yours first:"], connective: true })
  return {
    title: "Open promises",
    intent: "track commitments",
    window: "open, any date",
    pool: 1902,
    search: [12, 8, 16],
    steps: [
      {
        label: "Finding things people said they’d do",
        done: `${mine.length + owed.length} open`,
        apps: ["slack", "meet", "teams"],
        ms: 1100,
      },
      { label: "Checking which are already done", done: "2 closed since", ms: 700 },
    ],
    blocks,
    followups: ["What should I focus on today?", "What did we decide this month?"],
    apps: ["slack", "meet"],
  }
}

function matchDecisions(ctx: PlanContext, usable: (id: string) => boolean): Draft | null {
  const words = rawTokens(ctx.question)
  if (!hasAny(words, ["decid", "decision"])) return null
  const since = "2026-09-01"
  const seen = new Set<string>()
  const list = decisions
    .filter((d) => d.date >= since && d.status !== "superseded" && usable(d.source))
    .sort((a, b) => b.date.localeCompare(a.date))
    .filter((d) => (seen.has(d.title) ? false : (seen.add(d.title), true)))
    .slice(0, 6)
  const blocks: BlockSpec[] = [
    { kind: "p", runs: ["Decided this month, newest first:"], connective: true },
    ...list.map<BlockSpec>((d) => ({
      kind: "li",
      runs: [
        { strong: d.title },
        `${d.status === "proposed" ? " (proposed)" : ""} — ${firstName(ctx.people[d.by].name)}, ${fmtDay(d.date)}`,
        { cite: d.source },
        ".",
      ],
    })),
  ]
  return {
    title: "Decisions this month",
    intent: "list decisions",
    window: "Sep 1 – today",
    pool: 1902,
    search: [18, 11, 24],
    steps: [
      {
        label: "Pulling decisions from meetings, threads and tickets",
        done: `${list.length} decisions`,
        apps: ["meet", "slack", "linear"],
        ms: 1100,
      },
      { label: "Dropping ones that were later reversed", done: "1 superseded", ms: 600 },
    ],
    blocks,
    followups: ["Why did Atlas slip to Oct 14?", "What changed on Atlas since Monday?"],
    apps: ["meet", "slack", "linear", "notion"],
  }
}

function matchToday(
  ctx: PlanContext,
  usable: (id: string) => boolean,
  preview: boolean,
): Draft | null {
  if (preview) return null
  const words = rawTokens(ctx.question)
  if (!hasAny(words, ["focus", "plate", "priorit", "today", "morning", "brief"])) return null
  if (!hasAny(words, ["what", "my", "should", "i", "brief"])) return null
  if (entitiesIn(ctx.question).length) return null
  const brief = selectBrief(candidates, DEFAULT_BRIEF_SETTINGS, (id) => ctx.people[id].name)
  const blocks: BlockSpec[] = [
    { kind: "p", runs: ["{Count} today, most urgent first:"], connective: true, count: true },
    ...brief.brief.map<BlockSpec>((c) => {
      const runs: RunSpec[] = [{ strong: `${c.label}.` }, ` ${c.text}`]
      for (const s of c.sources) if (usable(s)) runs.push({ cite: s })
      return { kind: "li", runs }
    }),
  ]
  return {
    title: `Your ${weekdayLong(DEMO_TODAY)}`,
    intent: "plan the day",
    window: "today",
    pool: 1902,
    search: [9, 5, 14],
    steps: [
      {
        label: "Checking your calendar, promises and open threads",
        done: `${candidates.length} candidates`,
        apps: ["calendar", "slack", "teams"],
        ms: 1100,
      },
      {
        label: "Keeping only what needs you",
        done: `${brief.brief.length} for you · ${brief.held.length} held back`,
        ms: 800,
      },
    ],
    blocks,
    followups: ["Prep me for the Acme renewal call", "What did I promise this week?"],
    apps: ["calendar", "slack", "teams", "slides"],
  }
}

/** The whole passage when it’s short, else whole sentences up to `max` characters. */
function snippet(text: string, max = 200) {
  if (text.length <= max) return text
  const sentences = text.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [text]
  let out = ""
  for (const sentence of sentences) {
    if ((out + sentence).length > max) break
    out += sentence
  }
  return out.trim() || `${text.slice(0, max - 1).trim()}…`
}

/**
 * A question that names something (Acme, Atlas, the trial…) is answered only from
 * documents about it: a thread that merely shares a word with the question is not an answer.
 */
function onTopic(question: string) {
  const named = entitiesIn(question)
  return (doc: Doc) => named.length === 0 || named.some((e) => mentions(doc, e))
}

/**
 * Plain retrieval over what the readers can open in connected tools. `about` is the
 * intent that matched but couldn’t be answered as written; the search keeps its framing.
 */
function fallback(ctx: PlanContext, usable: (id: string) => boolean, about?: Draft): Draft {
  const relevant = onTopic(ctx.question)
  const { hits } = search(ctx.question, (d) => usable(d.id) && relevant(d), 6)
  const good = hits.filter((h) => h.score >= 0.34).slice(0, 4)
  const q = tokens(ctx.question).slice(0, 4)
  const connected = new Set(ctx.connected)
  const partial = about ? about.apps.some((a) => !connected.has(appConnector[a])) : false
  const lead = partial
    ? "From the tools that are connected, here’s what I found:"
    : about && ctx.audience !== "dm"
      ? "From what everyone here can open, here’s what I found:"
      : good.length === 1
        ? "Here’s the closest thing I found:"
        : "Here’s what I found, most relevant first:"
  const blocks: BlockSpec[] = good.length
    ? [
        { kind: "p", runs: [lead], connective: true },
        ...good.map<BlockSpec>((h) => ({
          kind: "li",
          runs: [{ strong: shortTitle(h.doc) }, ` — ${snippet(h.doc.text)}`, { cite: h.doc.id }],
        })),
        { kind: "p", runs: ["Want me to go deeper on one of these?"], connective: true },
      ]
    : []
  const apps = [...new Set(good.map((h) => h.doc.app))]
  const title = ctx.question.trim().replace(/[?.!]+$/, "")
  return {
    title: about?.title ?? capitalize(title.length > 60 ? `${title.slice(0, 58)}…` : title),
    intent: about?.intent ?? "look something up",
    entity: about?.entity,
    window: about?.window ?? (q.length ? `terms: ${q.join(", ")}` : undefined),
    pool: about?.pool ?? 900 + (hash(ctx.question) % 1000),
    search: [good.length * 7 + (hash(ctx.question) % 9), good.length * 4 + 2, good.length * 3],
    steps: [
      {
        label: "Understanding the question",
        done: q.length ? q.join(" · ") : "a general question",
        ms: 600,
      },
      {
        label: apps.length
          ? `Searching ${listNames(apps.map((a) => appName[a]))}`
          : "Searching everything connected",
        done: `${good.length} ${good.length === 1 ? "match" : "matches"}`,
        apps: apps.slice(0, 3),
        ms: 1100,
      },
      {
        label: "Ranking what’s relevant",
        done: good.length ? `${good.length} kept` : "nothing relevant",
        ms: 700,
      },
    ],
    blocks,
    consider: hits.slice(4, 6).map((h) => h.doc.id),
    followups: [],
    // Keep the tools the question usually needs, so a thin answer can say what’s missing.
    apps: [...new Set([...(about?.apps ?? []), ...apps])],
  }
}
