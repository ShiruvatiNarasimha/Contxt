import { describe, expect, it } from "vitest"

import { audiences, canOpen, readersFor, type AudienceId } from "../access"
import { docById, docs } from "../corpus"
import { entities } from "../knowledge"
import { directory, previewPersonas, type PersonId } from "../people"
import { appConnector, halcyonTools, type ConnectorId } from "../providers"
import { buildPlan, type PlanContext } from "./plan"
import { entitiesIn, mentions } from "./retrieve"
import { scenarios } from "./scenarios"
import { createParser, encodeEvent } from "./sse"
import { timeline } from "./stream"
import { capitalize } from "./text"
import type { AnswerEvent } from "./types"

function plan(question: string, over: Partial<PlanContext> = {}) {
  return buildPlan({
    question,
    asker: "tom",
    viewer: "tom",
    audience: "dm",
    connected: halcyonTools,
    people: directory,
    workspaceName: "Halcyon",
    ...over,
  })
}

const text = (p: ReturnType<typeof plan>) =>
  p.blocks
    .flatMap((b) => b.runs.map((r) => ("t" in r ? r.t : "strong" in r ? r.strong : "")))
    .join("")

const questions = [
  "Why did Atlas slip to Oct 14?",
  "Prep me for the Acme renewal call",
  "What did we promise Acme on SSO pricing?",
  "How long is the free trial?",
  "Which runbooks are stale?",
  "What’s the salary band for senior engineers?",
  "What does Pellam need before rollout?",
  "Why is HTTP/2 off on the edge proxy?",
  "Where does the CSV export fix stand?",
  "Can settle-daily drop its old alias?",
  "What does the board deck say?",
  "Is hiring paused?",
  "What changed on Atlas since Monday?",
  "What did we believe about Atlas on Sep 10?",
  "Who knows the payment retry queue best?",
  "What did I promise this week?",
  "What did we decide this month?",
  "What should I focus on today?",
  "Orbit Freight rate limits",
  "What’s our refund policy?",
  "What’s the lunch menu on Mars?",
  "What is Priya working on this week?",
  "What has Sofia been doing?",
]

describe("corpus", () => {
  it("quotes appear verbatim in their documents", () => {
    for (const doc of docs) expect(doc.text, doc.id).toContain(doc.quote)
  })

  it("every scenario cites only documents that exist", () => {
    for (const s of scenarios) {
      const walk = (runs: (typeof s.blocks)[number]["runs"]) =>
        runs.forEach(
          (r) =>
            typeof r === "object" &&
            "cite" in r &&
            expect(docById[r.cite], `${s.id} → ${r.cite}`).toBeDefined(),
        )
      for (const b of s.blocks) {
        walk(b.runs)
        for (const alt of b.alt ?? []) walk(alt.runs)
      }
    }
  })
})

describe("the audience rule", () => {
  const askers: PersonId[] = ["tom", ...previewPersonas]
  const contexts = ["dm", ...Object.keys(audiences)] as AudienceId[]

  it("never cites a source that any reader can’t open, for any question, asker, audience or set of tools", () => {
    const toolSets: ConnectorId[][] = [halcyonTools, ["slack", "teams"], ["slack"]]
    for (const connected of toolSets) {
      for (const question of questions) {
        for (const asker of askers) {
          for (const audience of contexts) {
            if (
              audience !== "dm" &&
              !audiences[audience as Exclude<AudienceId, "dm">].members.includes(asker)
            )
              continue
            const p = plan(question, { asker, audience, connected })
            const readers = readersFor(audience, asker)
            for (const s of p.sources) {
              expect(connected).toContain(appConnector[docById[s.id].app])
              for (const r of readers) {
                expect(
                  canOpen(r, docById[s.id].acl),
                  `${question} · ${asker} · ${audience} · ${s.id} · ${r}`,
                ).toBe(true)
              }
            }
          }
        }
      }
    }
  })

  it("still answers a known question from whatever is connected and open to the channel", () => {
    // Only Slack and Teams connected, asked in #launch-atlas: the scripted answer needs
    // Linear and Google, so Muse searches what is there instead of giving up.
    const p = plan("Why did Atlas slip to Oct 14?", {
      audience: "launch-atlas",
      connected: ["slack", "teams"],
    })
    expect(p.abstained).toBe(false)
    expect(p.sources.length).toBeGreaterThan(0)
    expect(p.missing).toEqual(expect.arrayContaining(["linear", "google"]))
    expect(text(p)).toContain("From the tools that are connected")

    const acme = plan("Prep me for the Acme renewal call", { connected: ["slack"] })
    expect(acme.abstained).toBe(false)
  })

  it("keeps an answer on what the question names, whatever is connected or shared", () => {
    // When nothing about the thing named is connected, or open to every reader, threads that
    // only share a word with the question (“risks”, “this week”) must not stand in for it.
    const templates = [
      "What changed on {x} this week?",
      "Who is working on {x}?",
      "Any risks with {x}?",
      "What did we promise {x}?",
    ]
    const toolSets: ConnectorId[][] = [halcyonTools, ["slack", "teams"], ["slack"], ["google"]]
    const audienceIds = ["dm", ...Object.keys(audiences)] as AudienceId[]
    for (const entity of entities) {
      for (const template of templates) {
        const question = template.replace("{x}", capitalize(entity.aliases[0]))
        const named = entitiesIn(question)
        expect(named.length, question).toBeGreaterThan(0)
        for (const connected of toolSets) {
          for (const audience of audienceIds) {
            const p = plan(question, { audience, connected })
            for (const s of p.sources) {
              expect(
                named.some((e) => mentions(docById[s.id], e)),
                `${question} · ${audience} · ${connected.join("+")} · ${s.id}`,
              ).toBe(true)
            }
          }
        }
      }
    }
  })

  it("never cites a tool that isn’t connected", () => {
    const connected: ConnectorId[] = ["slack", "notion"]
    for (const question of questions) {
      const p = plan(question, { connected })
      for (const s of p.sources) expect(connected).toContain(appConnector[docById[s.id].app])
    }
  })

  it("abstains for the intern on salaries without naming what’s hidden", () => {
    const p = plan("What’s the salary band for senior engineers?", { asker: "sam" })
    expect(p.abstained).toBe(true)
    expect(p.sources).toHaveLength(0)
    const everything = JSON.stringify({ blocks: p.blocks, steps: p.steps })
    expect(everything).not.toContain("Comp bands")
    expect(everything).not.toContain("172k")
  })

  it("tells an admin previewing someone what was hidden from them, and only in the inspector", () => {
    const p = plan("What’s the salary band for senior engineers?", { asker: "sam" })
    expect(p.access.excluded.map((e) => e.title)).toContain("Comp bands 2026")
    expect(JSON.stringify(p.blocks)).not.toContain("Comp bands")
  })

  it("answers the COO about Atlas from the transcript and the board deck, and offers the fix", () => {
    const p = plan("Why did Atlas slip to Oct 14?")
    expect(p.sources.map((s) => s.id)).toEqual(
      expect.arrayContaining(["linear-atl-212", "meet-launch-sync", "slides-q3-board"]),
    )
    expect(p.action?.id).toBe("act-slide6")
  })

  it("uses only public sources about Atlas in #launch-atlas, and says something was left out", () => {
    const p = plan("Why did Atlas slip to Oct 14?", { audience: "launch-atlas" })
    const ids = p.sources.map((s) => s.id)
    expect(ids).not.toContain("meet-launch-sync")
    expect(ids).not.toContain("slides-q3-board")
    expect(ids).toContain("notion-atlas-plan")
    expect(text(p)).not.toContain("board deck")
    expect(p.action).toBeUndefined()
  })

  it("keeps internal status out of the shared Pellam channel", () => {
    const p = plan("What does Pellam need before rollout?", { audience: "pellam-teams" })
    for (const s of p.sources) expect(docById[s.id].acl).toContain("pellam-shared")
    expect(text(p)).not.toContain("PLAT-88")
    expect(p.action).toBeUndefined()
  })

  it("abstains honestly on questions nothing covers", () => {
    expect(plan("What’s the lunch menu on Mars?").abstained).toBe(true)
  })
})

describe("streaming", () => {
  it("produces events in time order, ending with done", () => {
    const events = timeline(plan("Prep me for the Acme renewal call"))
    for (let i = 1; i < events.length; i++)
      expect(events[i].at).toBeGreaterThanOrEqual(events[i - 1].at)
    expect(events.at(-1)?.event.type).toBe("done")
  })

  it("parses events split across arbitrary chunk boundaries", () => {
    const events = timeline(plan("How long is the free trial?")).map((e) => e.event)
    const wire = events.map(encodeEvent).join("")
    const got: AnswerEvent[] = []
    const feed = createParser((e) => got.push(e))
    for (let i = 0; i < wire.length; i += 7) feed(wire.slice(i, i + 7))
    expect(got).toEqual(events)
  })
})
