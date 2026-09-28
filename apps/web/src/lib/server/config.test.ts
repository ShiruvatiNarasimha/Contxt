import { afterEach, describe, expect, it, vi } from "vitest"

import { apiUrl } from "./config"

vi.mock("server-only", () => ({}))

describe("apiUrl", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("falls back to the local API when unset or left blank", () => {
    vi.stubEnv("MUSE_API_URL", "")
    expect(apiUrl()).toBe("http://localhost:8000")
  })

  it("drops trailing slashes", () => {
    vi.stubEnv("MUSE_API_URL", "https://api.luno.test//")
    expect(apiUrl()).toBe("https://api.luno.test")
  })
})
