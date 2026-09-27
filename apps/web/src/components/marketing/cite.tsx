import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card"

import type { Source } from "./demo-data"

/**
 * A citation marker. Hover (or focus) shows the passage the claim came from;
 * on touch it jumps to the numbered source list, which is right below anyway.
 */
export function Cite({ n, source, targetId }: { n: number; source: Source; targetId: string }) {
  return (
    <HoverCard openDelay={80} closeDelay={60}>
      <HoverCardTrigger asChild>
        <a
          href={`#${targetId}`}
          aria-label={`Source ${n}: ${source.tool}, ${source.title}`}
          className="relative -top-[0.45em] ml-px rounded-[2px] px-px font-mono text-[10px] leading-none text-signal hover:bg-signal-soft"
        >
          {n}
        </a>
      </HoverCardTrigger>
      <HoverCardContent
        side="top"
        align="start"
        sideOffset={8}
        className="w-80 overflow-hidden rounded-md border-rule bg-paper-raised p-0 text-ink shadow-[0_16px_40px_-16px_rgb(28_26_22/0.35)]"
      >
        <div className="flex items-center justify-between border-b border-rule px-3 py-2 font-mono text-[11px] text-ink-3">
          <span>{source.tool}</span>
          <span className="text-signal tabular-nums">{n}</span>
        </div>
        <div className="px-3 pt-2.5 pb-3">
          <p className="text-[13px] font-medium">{source.title}</p>
          <blockquote className="mt-1.5 text-[13px] leading-snug text-ink-2">
            “{source.excerpt}”
          </blockquote>
          <p className="mt-2 font-mono text-[11px] text-ink-3">{source.meta}</p>
        </div>
      </HoverCardContent>
    </HoverCard>
  )
}
