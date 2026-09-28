import { describe, expect, it } from "vitest"

import { people } from "../../demo-data"
import {
  ASK_AT,
  FAST_FORWARD_AT,
  RACE_END,
  SIM_END,
  SIM_START,
  around,
  formatClock,
  formatElapsed,
  lunoAnswer,
  lunoSources,
  raceAt,
  simAt,
} from "./race-script"

describe("race", () => {
  it("starts empty", () => {
    const f = raceAt(0)
    expect(f.asked).toBe(false)
    expect(f.around.shown).toBe(0)
    expect(f.luno.thinking).toBe(false)
    expect(f.sim).toBe(SIM_START)
  })

  it("never runs the clock backwards", () => {
    let last = simAt(0)
    for (let t = 0; t <= RACE_END; t += 25) {
      const sim = simAt(t)
      expect(sim).toBeGreaterThanOrEqual(last)
      last = sim
    }
    expect(simAt(RACE_END)).toBe(SIM_END)
  })

  it("keeps real time until the fast-forward", () => {
    expect(simAt(ASK_AT + 3000)).toBeCloseTo(SIM_START + 3, 5)
    expect(raceAt(FAST_FORWARD_AT - 1).fastForward).toBe(false)
    expect(raceAt(FAST_FORWARD_AT).fastForward).toBe(true)
  })

  it("has Luno answer before the fast-forward starts", () => {
    const f = raceAt(FAST_FORWARD_AT - 1)
    expect(f.luno.answered).toBe(true)
    expect(f.luno.action).toBe(true)
    expect(f.around.shown).toBe(0)
  })

  it("shows the other lane in order, at the time of day each thing happened", () => {
    around.forEach((item, i) => {
      expect(raceAt(item.at - 1).around.shown).toBe(i)
      expect(raceAt(item.at).around.shown).toBe(i + 1)
      expect(simAt(item.at)).toBeCloseTo(item.sim, 5)
    })
  })

  it("waits on Priya between asking and her reply", () => {
    const asked = around.find((item) => item.id === "ask-priya")!
    const replied = around.find((item) => item.id === "priya")!
    expect(raceAt(asked.at).around.waiting?.on).toBe("Priya")
    expect(raceAt(replied.at).around.waiting).toBeNull()
  })

  it("ends with the afternoon spent and three people interrupted", () => {
    const f = raceAt(RACE_END)
    expect(f.done).toBe(true)
    expect(f.around.shown).toBe(around.length)
    expect(f.around.outcome).toBe(true)
    expect(f.around.interrupted).toEqual([people.dana, people.priya, people.sofia])
    expect(formatElapsed(f.around.elapsed)).toBe("4 h 28 min")
    expect(f.luno.elapsed).toBeLessThan(10)
  })

  it("cites only sources it lists", () => {
    const cites = lunoAnswer.flatMap((b) =>
      b.runs.flatMap((r) => (typeof r === "object" && "cite" in r ? [r.cite] : [])),
    )
    for (const n of cites) expect(lunoSources[n - 1]).toBeDefined()
  })

  it("formats clocks and durations", () => {
    expect(formatClock(SIM_START + 4.9, true)).toBe("10:12:04")
    expect(formatClock(SIM_END, false)).toBe("14:40")
    expect(formatElapsed(5.44)).toBe("5.4 s")
    expect(formatElapsed(19 * 60 + 5)).toBe("19 min")
    expect(formatElapsed(65 * 60)).toBe("1 h 5 min")
  })
})
