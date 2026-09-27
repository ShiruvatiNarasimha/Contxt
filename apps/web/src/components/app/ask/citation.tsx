"use client"

import { ExternalLinkIcon, LockIcon } from "lucide-react"

import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card"
import type { SourceCard } from "@/lib/demo/engine/types"
import { appName } from "@/lib/demo/providers"
import { fmtDate } from "@/lib/demo/time"

import { AppIcon } from "../common/logos"

/** A citation marker. Hover or focus shows the passage the claim rests on. */
export function Citation({ source, n }: { source: SourceCard | undefined; n: number }) {
  if (!source) {
    return <sup className="ml-px font-mono text-[10px] text-signal">{n}</sup>
  }
  return (
    <HoverCard openDelay={80} closeDelay={80}>
      <HoverCardTrigger asChild>
        <a
          href={source.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Source ${n}: ${source.title}`}
          className="relative -top-[0.5em] ml-[2px] inline-flex h-[14px] min-w-[13px] items-center justify-center rounded-[3px] bg-signal-soft px-[2px] font-mono text-[9.5px] leading-none text-signal no-underline transition-colors hover:bg-signal hover:text-paper-raised"
        >
          {n}
        </a>
      </HoverCardTrigger>
      <HoverCardContent
        side="top"
        align="start"
        sideOffset={6}
        className="w-[340px] overflow-hidden border-rule bg-paper-raised p-0 text-ink shadow-[0_18px_44px_-18px_rgb(21_20_18/0.4)]"
      >
        <SourcePreview source={source} />
      </HoverCardContent>
    </HoverCard>
  )
}

export function SourcePreview({ source }: { source: SourceCard }) {
  return (
    <div>
      <div className="flex items-center justify-between gap-3 border-b border-rule px-3 py-2">
        <span className="flex min-w-0 items-center gap-2 font-mono text-[11px] text-ink-3">
          <AppIcon app={source.app} className="size-3.5" />
          <span className="truncate">{source.location}</span>
        </span>
        <span className="font-mono text-[11px] text-signal tabular-nums">{source.n}</span>
      </div>
      <div className="px-3 pt-2.5 pb-3">
        <p className="text-[13px] leading-snug font-medium">{source.title}</p>
        <blockquote className="mt-2 border-l-2 border-signal/60 pl-2.5 text-[13px] leading-relaxed text-ink-2">
          “{source.quote}”
        </blockquote>
        <p className="mt-2.5 font-mono text-[11px] text-ink-3">
          {source.author} · {fmtDate(source.date)}
          {source.status ? ` · ${source.status}` : ""}
        </p>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-rule bg-paper px-3 py-2 text-[11px]">
        <span className="flex min-w-0 items-center gap-1.5 text-ink-3">
          <LockIcon aria-hidden className="size-3 shrink-0" strokeWidth={2} />
          <span className="truncate">{source.audience}</span>
        </span>
        <a
          href={source.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1 text-ink-2 hover:text-ink"
        >
          Open in {appName[source.app]}
          <ExternalLinkIcon className="size-3" strokeWidth={2} />
        </a>
      </div>
    </div>
  )
}
