import { describe, expect, it } from "vitest"

import { people } from "../../demo-data"
import {
  answerLength,
  answerOf,
  askers,
  canAsk,
  check,
  citeNumbers,
  lensAt,
  lensEnd,
  readersOf,
  sources,
  type Place,
} from "./lens-script"

const places: Place[] = ["dm", "channel"]
const cases = places.flatMap((place) =>
  askers.filter((a) => canAsk(place, a)).map((asker) => ({ place, asker })),
)

describe.each(cases)("$asker.name in $place", ({ place, asker }) => {
  const readers = readersOf(place, asker)
  const verdicts = check(readers)
  const answer = answerOf(place, asker)

  it("cites only sources every reader can open", () => {
    for (const run of answer) {
      if (typeof run === "string") continue
      const source = sources.find((s) => s.key === run.src)!
      for (const reader of readers) expect(source.openTo).toContain(reader)
    }
  })

  it("uses exactly the sources that passed the check", () => {
    const cited = new Set(citeNumbers(answer).keys())
    const passed = new Set(verdicts.filter((v) => v.open).map((v) => v.key))
    expect(cited).toEqual(passed)
  })

  it("names who couldn’t open each withheld source", () => {
    for (const v of verdicts) {
      if (v.open) expect(v.blocked).toEqual([])
      else expect(v.blocked.length).toBeGreaterThan(0)
    }
  })

  it("checks every source before answering, and ends complete", () => {
    const end = lensEnd(answer)
    for (let t = 0; t <= end; t += 25) {
      const f = lensAt(t, answer)
      if (f.answerChars > 0) expect(f.checked).toBe(sources.length)
    }
    const f = lensAt(end, answer)
    expect(f.done).toBe(true)
    expect(f.answerChars).toBe(answerLength(answer))
    expect(f.stages.every((s) => s === "done")).toBe(true)
  })
})

describe("who can ask where", () => {
  it("keeps people outside #deal-acme from asking there", () => {
    expect(canAsk("channel", people.sam)).toBe(false)
    expect(canAsk("dm", people.sam)).toBe(true)
  })

  it("leaves the deal out of the channel because Dana can’t open it", () => {
    const deal = check(readersOf("channel", people.tom)).find((v) => v.key === "deal")!
    expect(deal).toEqual({ key: "deal", open: false, blocked: ["Dana"] })
  })
})
