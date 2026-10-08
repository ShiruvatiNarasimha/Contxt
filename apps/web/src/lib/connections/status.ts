// How a connection reads to people. Pure, so every screen says the same thing.
import type { Schemas } from "@/lib/api/types"

type Connection = Schemas["ConnectionOut"]

export type ConnectionState = "connecting" | "reading" | "paused" | "failing" | "ready"

export function stateOf(c: Pick<Connection, "status" | "syncing">): ConnectionState {
  if (c.status === "error") return "failing"
  if (c.status === "paused") return "paused"
  if (c.status === "connecting") return "connecting"
  return c.syncing ? "reading" : "ready"
}

export function percent(progress: number) {
  return Math.max(0, Math.min(100, Math.round(progress * 100)))
}

/** “Reading · 42%”, “Paused”, “Up to date”… */
export function stateLabel(c: Pick<Connection, "status" | "syncing" | "progress">) {
  switch (stateOf(c)) {
    case "failing":
      return "Needs attention"
    case "paused":
      return "Paused"
    case "connecting":
      return "Starting"
    case "reading":
      return `Reading · ${percent(c.progress)}%`
    case "ready":
      return "Up to date"
  }
}

/** “1 document”, “2,318 documents”. */
export function count(n: number, one: string, many = `${one}s`) {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`
}

/** Totals across connections, for summary figures. */
export function totals(connections: Pick<Connection, "documents" | "passages" | "embedded">[]) {
  return connections.reduce(
    (t, c) => ({
      documents: t.documents + c.documents,
      passages: t.passages + c.passages,
      embedded: t.embedded + c.embedded,
    }),
    { documents: 0, passages: 0, embedded: 0 },
  )
}
