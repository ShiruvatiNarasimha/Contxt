"use client"

import { useNow } from "@/lib/demo/hooks"
import { dateTime, relativeTime, shortDate } from "@/lib/format"

/**
 * A timestamp people read at a glance (“12 min ago”), exact on hover. Renders the
 * date on the server and switches to relative time once the clock is known, so
 * server and client HTML always agree.
 */
export function RelativeTime({ iso, className }: { iso: string; className?: string }) {
  const now = useNow()
  return (
    <time dateTime={iso} title={dateTime(iso)} className={className} suppressHydrationWarning>
      {now ? relativeTime(iso, now) : shortDate(iso)}
    </time>
  )
}
