import { describe, expect, it } from "vitest"

import { modeFor, proposals, route } from "./actions"
import { candidates, selectBrief } from "./briefs"
import { directory } from "./people"

const nameOf = (id: keyof typeof directory) => directory[id].name

describe("action routing", () => {
  it("never lets a policy run something that came from content", () => {
    const injected = proposals.find((p) => p.origin === "content")!
    for (const mode of ["off", "ask", "auto_internal", "auto"] as const) {
      expect(route(injected, mode).verdict).toBe("blocked")
    }
  })

  it("always needs a person for anything external, whatever the policy", () => {
    const external = proposals.find((p) => p.external && p.origin === "person")!
    for (const mode of ["ask", "auto_internal", "auto"] as const) {
      expect(route(external, mode).verdict).toBe("approve")
    }
  })

  it("runs internal changes automatically only when a rule allows it", () => {
    const internal = {
      origin: "person",
      recipientFrom: "people",
      external: false,
      kind: "hubspot-note",
    } as const
    expect(route(internal, modeFor("hubspot-note")).verdict).toBe("approve")
    expect(
      route(internal, modeFor("hubspot-note", { "hubspot-note": "auto_internal" })).verdict,
    ).toBe("automatic")
  })
})

describe("brief selection", () => {
  it("never sends more than the limit, and nothing below the bar or owned by someone else", () => {
    for (let limit = 1; limit <= 6; limit++) {
      for (const quietHours of [true, false]) {
        const brief = selectBrief(candidates, { limit, quietHours }, nameOf)
        expect(brief.brief.length).toBeLessThanOrEqual(limit)
        for (const c of [...brief.brief, ...brief.pings]) {
          expect(c.score).toBeGreaterThanOrEqual(0.5)
          expect(c.owner).toBeUndefined()
        }
        if (quietHours) expect(brief.pings).toHaveLength(0)
      }
    }
  })
})
