import { describe, expect, it } from "vitest"

import { feedOf } from "./feed"
import type { ConnectionList } from "./use-polled-connections"

const stream = (over: Partial<ConnectionList["connections"][number]["streams"][number]>) => ({
  key: "#general",
  label: "#general",
  detail: null,
  status: "idle" as const,
  documents: 2,
  backfill_done: true,
  last_run_at: "2026-09-24T13:00:00Z",
  last_error: null,
  excludable: true,
  ...over,
})

describe("feedOf", () => {
  it("lists places read and left out, newest first, and skips what is still reading", () => {
    const list = {
      available: ["slack"],
      people: 3,
      connections: [
        {
          id: "c1",
          provider: "slack",
          name: "Slack",
          mode: "sample",
          status: "active",
          connected_at: "2026-09-24T12:59:00Z",
          connected_by: "Tom Becker",
          last_synced_at: null,
          last_error: null,
          documents: 3,
          passages: 3,
          embedded: 3,
          syncing: true,
          progress: 0.5,
          activity: [],
          streams: [
            stream({ key: "#general", label: "#general", last_run_at: "2026-09-24T13:00:00Z" }),
            stream({
              key: "#eng",
              label: "#eng",
              documents: 1,
              last_run_at: "2026-09-24T13:01:00Z",
            }),
            stream({ key: "#support", label: "#support", backfill_done: false, status: "running" }),
            stream({
              key: "#people-ops",
              label: "#people-ops",
              status: "excluded",
              backfill_done: false,
              last_run_at: null,
            }),
          ],
        },
      ],
    } satisfies ConnectionList

    expect(feedOf(list).map((f) => [f.label, f.text])).toEqual([
      ["Read", "#eng · 1 document"],
      ["Read", "#general · 2 documents"],
      ["Skipped", "#people-ops — left out, never fetched"],
    ])
  })
})
