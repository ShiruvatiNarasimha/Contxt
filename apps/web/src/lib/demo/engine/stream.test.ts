import { describe, expect, it } from "vitest"

import { chunk } from "./stream"

describe("chunk", () => {
  it("keeps every character, including leading and trailing spaces", () => {
    for (const text of [
      " after payment retries failed",
      "Oct 14",
      "ends with space ",
      "  two leading",
      "one",
    ]) {
      expect(chunk(text).join("")).toBe(text)
    }
  })
})
