import { describe, expect, it } from "vitest"

import { BAR, candidates, selectBrief } from "./brief-script"

const settings = [1, 2, 3, 4, 5].flatMap((limit) =>
  [true, false].map((quietHours) => ({ limit, quietHours })),
)

describe.each(settings)("brief with limit $limit, quiet hours $quietHours", (s) => {
  const b = selectBrief(candidates, s)

  it("never goes over the limit", () => {
    expect(b.brief.length).toBeLessThanOrEqual(s.limit)
  })

  it("never sends anything below the bar, or anything that belongs to someone else", () => {
    for (const c of [...b.brief, ...b.pings]) {
      expect(c.score).toBeGreaterThanOrEqual(BAR)
      expect(c.owner).toBeUndefined()
    }
  })

  it("keeps overnight news out of quiet hours", () => {
    if (s.quietHours) expect(b.pings).toEqual([])
    expect(b.brief.some((c) => c.overnight)).toBe(false)
  })

  it("orders the brief by score", () => {
    const scores = b.brief.map((c) => c.score)
    expect(scores).toEqual([...scores].sort((x, y) => y - x))
  })

  it("accounts for every candidate exactly once", () => {
    expect(Object.keys(b.outcome).sort()).toEqual(candidates.map((c) => c.id).sort())
    expect(b.brief.length + b.pings.length + b.held.length).toBe(candidates.length)
    expect(b.sent).toBe(b.brief.length + b.pings.length)
  })
})

describe("Priya’s Thursday", () => {
  it("sends the top three by default", () => {
    const b = selectBrief(candidates, { limit: 3, quietHours: true })
    expect(b.brief.map((c) => c.id)).toEqual(["review", "sofia", "leo"])
    expect(b.sent).toBe(3)
  })

  it("doesn’t fill spare room with noise", () => {
    const b = selectBrief(candidates, { limit: 5, quietHours: true })
    expect(b.brief).toHaveLength(4)
    expect(b.roomLeft).toBe(1)
  })

  it("pings overnight only when quiet hours are off", () => {
    const b = selectBrief(candidates, { limit: 3, quietHours: false })
    expect(b.pings.map((c) => c.id)).toEqual(["deploy"])
  })
})
