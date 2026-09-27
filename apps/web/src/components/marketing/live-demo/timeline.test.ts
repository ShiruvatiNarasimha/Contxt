import { describe, expect, it } from "vitest"

import { scenarios } from "./scenarios"
import { answerLength, frameAt, schedule } from "./timeline"

describe.each(scenarios.map((s) => [s.id, s] as const))("scenario %s", (_, scenario) => {
  const sch = schedule(scenario)

  it("schedules phases in order", () => {
    const points = [
      sch.typeStart,
      sch.typeEnd,
      sch.sendAt,
      sch.thinkStart,
      ...sch.stepEnds,
      sch.answerStart,
      sch.answerEnd,
    ]
    expect(points).toEqual([...points].sort((a, b) => a - b))
    expect(sch.end).toBeGreaterThanOrEqual(sch.answerEnd)
  })

  it("keeps inspector stages sequential and inside the run", () => {
    expect(sch.stageEnds).toEqual([...sch.stageEnds].sort((a, b) => a - b))
    expect(sch.stageStarts[0]).toBe(sch.thinkStart)
    expect(Math.max(...sch.stageEnds)).toBeLessThanOrEqual(sch.end)
  })

  it("starts empty", () => {
    const f = frameAt(scenario, sch, 0)
    expect(f.composer).toBe("")
    expect(f.sent).toBe(false)
    expect(f.steps.every((s) => s === "pending")).toBe(true)
    expect(f.stages.every((s) => s === "pending")).toBe(true)
    expect(f.answerChars).toBe(0)
  })

  it("types the question, then clears the composer when sent", () => {
    expect(frameAt(scenario, sch, sch.typeEnd).composer).toBe(scenario.question.text)
    expect(frameAt(scenario, sch, sch.sendAt).composer).toBe("")
    expect(frameAt(scenario, sch, sch.sendAt).sent).toBe(true)
  })

  it("has exactly one active step while thinking", () => {
    for (const end of sch.stepEnds) {
      const f = frameAt(scenario, sch, end - 1)
      expect(f.steps.filter((s) => s === "active")).toHaveLength(1)
    }
  })

  it("ends with everything finished", () => {
    const f = frameAt(scenario, sch, sch.end)
    expect(f.done).toBe(true)
    expect(f.steps.every((s) => s === "done")).toBe(true)
    expect(f.stages.every((s) => s === "done")).toBe(true)
    expect(f.answerChars).toBe(answerLength(scenario.answer))
    expect(f.actionVisible).toBe(Boolean(scenario.action))
  })

  it("jumps straight to the end for reduced motion", () => {
    expect(frameAt(scenario, sch, Number.POSITIVE_INFINITY).done).toBe(true)
  })

  it("cites only sources it lists", () => {
    const cites = scenario.answer.flatMap((b) =>
      b.runs.flatMap((r) => (typeof r === "object" && "cite" in r ? [r.cite] : [])),
    )
    for (const n of cites) expect(scenario.sources[n - 1]).toBeDefined()
  })
})
