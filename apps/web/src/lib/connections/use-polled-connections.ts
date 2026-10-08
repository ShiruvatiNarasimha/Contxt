"use client"

// Connection state for screens outside the workspace layout (onboarding), fetched
// through our own route handler and refreshed while anything is still syncing.
import { useCallback, useEffect, useState } from "react"

import type { Schemas } from "@/lib/api/types"

export type ConnectionList = Schemas["ConnectionList"]

export function usePolledConnections(slug: string | null, every = 2000) {
  const [list, setList] = useState<ConnectionList | null>(null)
  const [tick, setTick] = useState(0)
  const refresh = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    if (!slug) return
    const controller = new AbortController()
    fetch(`/api/workspaces/${slug}/connections`, { signal: controller.signal, cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<ConnectionList>) : null))
      .then((data) => {
        if (data) setList(data)
      })
      .catch(() => undefined)
    return () => controller.abort()
  }, [slug, tick])

  const syncing = list?.connections.some((c) => c.syncing) ?? false
  useEffect(() => {
    if (!slug || !syncing) return
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh()
    }, every)
    return () => window.clearInterval(id)
  }, [slug, syncing, every, refresh])

  return { list, refresh }
}
