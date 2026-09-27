import { describe, expect, it } from "vitest"

import {
  CONFLICT_END,
  GATE_ASK,
  GATE_VERIFY,
  answer,
  checks,
  conflictAt,
  sources,
} from "./conflict-script"

describe("conflict", () => {
  it("orders its gates", () => {
    expect(GATE_ASK).toBeLessThan(GATE_VERIFY)
    expect(GATE_VERIFY).toBeLessThan(CONFLICT_END)
  })

  it("starts empty", () => {
    const f = conflictAt(0)
    expect(f.asked).toBe(false)
    expect(f.cards).toBe(false)
    expect(f.checks).toBe(0)
  })

  it("answers and offers the fix before waiting for the reader", () => {
    const f = conflictAt(GATE_ASK)
    expect(f.verdict).toBe(true)
    expect(f.answered).toBe(true)
    expect(f.askCard).toBe(true)
    expect(f.requested).toBe(false)
    expect(f.checks).toBe(checks.length)
    expect(f.results).toBe(checks.length)
  })

  it("only asks Marcus once the reader has said so", () => {
    expect(conflictAt(GATE_ASK + 1).requested).toBe(true)
  })

  it("has the sources agree before asking for verification", () => {
    const f = conflictAt(GATE_VERIFY)
    expect(f.fixed).toBe(true)
    expect(f.agree).toBe(true)
    expect(f.verifyCard).toBe(true)
    expect(f.verified).toBe(false)
  })

  it("answers the next person from the verified answer", () => {
    const f = conflictAt(CONFLICT_END)
    expect(f.verified).toBe(true)
    expect(f.followUp).toBe(true)
    expect(f.instant).toBe(true)
    expect(f.done).toBe(true)
  })

  it("never shows more results than checks", () => {
    for (let t = 0; t <= CONFLICT_END; t += 50) {
      const f = conflictAt(t)
      expect(f.results).toBeLessThanOrEqual(f.checks)
    }
  })

  it("cites only sources it lists", () => {
    const cites = answer.flatMap((b) =>
      b.runs.flatMap((r) => (typeof r === "object" && "cite" in r ? [r.cite] : [])),
    )
    for (const n of cites) expect(sources[n - 1]).toBeDefined()
  })
})
