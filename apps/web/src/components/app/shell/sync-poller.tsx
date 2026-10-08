"use client"

// While a tool is syncing, re-render the server components every few seconds so
// progress, counts and statuses stay current. Stops as soon as nothing is syncing,
// and while the tab is hidden.
import { useRouter } from "next/navigation"
import { useEffect } from "react"

export function SyncPoller({ active, every = 2500 }: { active: boolean; every?: number }) {
  const router = useRouter()
  useEffect(() => {
    if (!active) return
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh()
    }, every)
    return () => window.clearInterval(id)
  }, [active, every, router])
  return null
}
