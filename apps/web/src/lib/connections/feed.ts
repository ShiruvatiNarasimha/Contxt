// What a first sync has done so far, as a feed: places read, places left out.
import { count } from "./status"
import type { ConnectionList } from "./use-polled-connections"

export type FeedItem = {
  key: string
  at: string
  provider: string
  label: string
  text: string
  tone?: "signal" | "ok"
}

/** What the sync has done so far, newest first: places read and places left out. */
export function feedOf(list: ConnectionList): FeedItem[] {
  const items: FeedItem[] = []
  for (const c of list.connections) {
    for (const s of c.streams) {
      if (s.status === "excluded") {
        items.push({
          key: `${c.provider}:${s.key}:skip`,
          at: s.last_run_at ?? c.connected_at ?? "",
          provider: c.provider,
          label: "Skipped",
          text: `${s.label} — left out, never fetched`,
          tone: "signal",
        })
      } else if (s.backfill_done) {
        items.push({
          key: `${c.provider}:${s.key}:read`,
          at: s.last_run_at ?? "",
          provider: c.provider,
          label: "Read",
          text: `${s.label} · ${count(s.documents, "document")}`,
        })
      }
    }
  }
  return items.sort((a, b) => b.at.localeCompare(a.at))
}
