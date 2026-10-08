import { describe, expect, it } from "vitest"

import { relativeTime, shortDate, wallClock } from "./format"

const now = new Date(2026, 8, 24, 9, 12).getTime() // Thu, Sep 24, 09:12 local

const at = (y: number, m: number, d: number, hh = 0, mm = 0) =>
  new Date(y, m - 1, d, hh, mm).toISOString()

describe("relativeTime", () => {
  it("reads like a person would say it", () => {
    expect(relativeTime(at(2026, 9, 24, 9, 12), now)).toBe("Just now")
    expect(relativeTime(at(2026, 9, 24, 9, 0), now)).toBe("12 min ago")
    expect(relativeTime(at(2026, 9, 24, 6, 30), now)).toBe("2 h ago")
    expect(relativeTime(at(2026, 9, 23, 23, 50), now)).toBe("Yesterday")
    expect(relativeTime(at(2026, 9, 22, 12, 0), now)).toBe("Tue")
    expect(relativeTime(at(2026, 9, 11, 14, 32), now)).toBe("Sep 11")
    expect(relativeTime(at(2025, 3, 2), now)).toBe("Mar 2, 2025")
  })

  it("never says “ago” about the future", () => {
    expect(relativeTime(at(2026, 10, 1), now)).toBe(shortDate(at(2026, 10, 1), now))
  })
})

describe("wallClock", () => {
  it("reads an instant on the workspace's clock", () => {
    expect(wallClock("2026-09-23T20:02:00Z", "America/New_York")).toBe("2026-09-23T16:02")
    expect(wallClock("2026-09-23T20:02:00+00:00", "Europe/Berlin")).toBe("2026-09-23T22:02")
    expect(wallClock("2026-09-24T00:30:00Z", null)).toBe("2026-09-24T00:30")
  })

  it("falls back to UTC for a zone it doesn't know, and passes junk through", () => {
    expect(wallClock("2026-09-24T00:30:00Z", "Mars/Olympus")).toBe("2026-09-24T00:30")
    expect(wallClock("not a date", "UTC")).toBe("not a date")
  })
})
