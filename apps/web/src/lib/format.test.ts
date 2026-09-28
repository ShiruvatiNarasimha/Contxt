import { describe, expect, it } from "vitest"

import { relativeTime, shortDate } from "./format"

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
