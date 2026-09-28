"use client"

import { useLiveConversations } from "./store"

/** Recent conversations: the server’s list, plus ones started on this page that it
 * doesn’t have yet (newest first). */
export function useRecentConversations(server: { id: string; title: string }[]) {
  const live = useLiveConversations()
  const known = new Set(server.map((c) => c.id))
  const fresh = Object.values(live)
    .filter((c) => !known.has(c.id) && !c.id.startsWith("new_"))
    .map((c) => ({ id: c.id, title: c.title }))
    .reverse()
  return [...fresh, ...server]
}
