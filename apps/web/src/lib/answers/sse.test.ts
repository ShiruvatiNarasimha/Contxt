import { describe, expect, it } from "vitest"

import { createParser } from "./sse"
import type { AnswerEvent } from "./types"

const stream =
  'event: meta\ndata: {"type":"meta","title":"Q"}\n\n' +
  ": keep-alive\n\n" +
  'event: delta\ndata: {"type":"delta","runs":[{"t":"Atlas ✓"}]}\n\n' +
  'event: done\ndata: {"type":"done","abstained":false}\n\n'

describe("createParser", () => {
  it("reads every event whatever the chunk boundaries, and skips keep-alives", () => {
    for (let cut = 1; cut < stream.length; cut++) {
      const events: AnswerEvent[] = []
      const feed = createParser((e) => events.push(e))
      feed(stream.slice(0, cut))
      feed(stream.slice(cut))
      expect(events.map((e) => e.type)).toEqual(["meta", "delta", "done"])
    }
  })

  it("accepts CRLF line endings", () => {
    const events: AnswerEvent[] = []
    createParser((e) => events.push(e))(stream.replace(/\n/g, "\r\n"))
    expect(events).toHaveLength(3)
  })
})
