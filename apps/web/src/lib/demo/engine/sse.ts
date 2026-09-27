// Server-sent events, both directions: `encodeEvent` on the route handler, and a
// parser that tolerates chunks split anywhere (mid-line, mid-event, mid-character is
// handled by the TextDecoder upstream) on the client.
import type { AnswerEvent } from "./types"

export function encodeEvent(event: AnswerEvent) {
  return `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`
}

export function createParser(onEvent: (event: AnswerEvent) => void) {
  let buffer = ""
  return function feed(chunk: string) {
    buffer += chunk.replace(/\r\n/g, "\n")
    let boundary = buffer.indexOf("\n\n")
    while (boundary !== -1) {
      const raw = buffer.slice(0, boundary)
      buffer = buffer.slice(boundary + 2)
      const data = raw
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).replace(/^ /, ""))
        .join("\n")
      if (data) onEvent(JSON.parse(data) as AnswerEvent)
      boundary = buffer.indexOf("\n\n")
    }
  }
}
