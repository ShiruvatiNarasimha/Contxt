import { describe, expect, it } from "vitest"

import { parseExclusion } from "./exclusions"

describe("parseExclusion", () => {
  it("reads Slack channels by name, lower-cased", () => {
    expect(parseExclusion(" #People-Ops ")).toEqual({
      provider: "slack",
      kind: "channel",
      external_id: "#people-ops",
      label: "#people-ops",
    })
  })

  it("reads Drive folders with any separator people type", () => {
    for (const raw of ["Drive › Legal", "drive > Legal", "Drive/Legal", "Drive  ›   Legal"]) {
      expect(parseExclusion(raw)).toMatchObject({
        provider: "google",
        kind: "folder",
        external_id: "Drive › Legal",
      })
    }
  })

  it("refuses anything it can’t place", () => {
    for (const raw of ["", "#", "people-ops", "Drive", "Drive › ", "# spaces here"]) {
      expect(parseExclusion(raw)).toBeNull()
    }
  })
})
