import { describe, expect, it } from "vitest"

import { count, percent, stateLabel, stateOf, totals } from "./status"

describe("connection states", () => {
  it("puts failures and pauses ahead of sync progress", () => {
    expect(stateOf({ status: "error", syncing: false })).toBe("failing")
    expect(stateOf({ status: "paused", syncing: true })).toBe("paused")
    expect(stateOf({ status: "connecting", syncing: true })).toBe("connecting")
    expect(stateOf({ status: "active", syncing: true })).toBe("reading")
    expect(stateOf({ status: "active", syncing: false })).toBe("ready")
  })

  it("labels progress as a whole percentage, clamped", () => {
    expect(stateLabel({ status: "active", syncing: true, progress: 0.426 })).toBe("Reading · 43%")
    expect(percent(1.2)).toBe(100)
    expect(percent(-1)).toBe(0)
    expect(stateLabel({ status: "active", syncing: false, progress: 1 })).toBe("Up to date")
  })

  it("counts in words people read", () => {
    expect(count(1, "document")).toBe("1 document")
    expect(count(2318, "document")).toBe("2,318 documents")
    expect(count(2, "person", "people")).toBe("2 people")
  })

  it("adds up connections", () => {
    expect(
      totals([
        { documents: 3, passages: 5, embedded: 4 },
        { documents: 1, passages: 2, embedded: 2 },
      ]),
    ).toEqual({ documents: 4, passages: 7, embedded: 6 })
  })
})
