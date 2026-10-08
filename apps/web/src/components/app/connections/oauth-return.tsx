"use client"

// Back from a tool’s consent page: say what happened once, then tidy the address.
import { useRouter, useSearchParams } from "next/navigation"
import { useEffect, useRef } from "react"
import { toast } from "sonner"

export function OAuthReturn({ name, href }: { name: string; href: string }) {
  const params = useSearchParams()
  const router = useRouter()
  const shown = useRef(false)
  const connected = params.get("connected") === "1"
  const error = params.get("error")

  useEffect(() => {
    if (shown.current || (!connected && !error)) return
    shown.current = true
    if (connected) {
      toast.success(`${name} connected`, {
        description: "Luno is reading it now. Progress shows on this page.",
      })
    } else {
      toast.error(`${name} wasn’t connected`, { description: error ?? undefined })
    }
    router.replace(href, { scroll: false })
  }, [connected, error, name, href, router])

  return null
}
