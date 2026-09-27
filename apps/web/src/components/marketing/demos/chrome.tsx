import { PauseIcon, PlayIcon, RotateCcwIcon } from "lucide-react"
import type { ComponentProps, ReactNode } from "react"

import { cn } from "@/lib/utils"

import type { Playhead } from "./use-playhead"

/**
 * The window every figure below the hero sits in: the same paper, rule and lift
 * as the hero demo, so the page reads as one product seen from several sides.
 */
export function DemoWindow({
  bar,
  children,
  className,
}: {
  bar: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-lg border border-rule-strong/70 bg-paper-raised text-ink",
        "shadow-[0_1px_2px_rgb(21_20_18/0.04),0_28px_72px_-36px_rgb(21_20_18/0.32)]",
        className,
      )}
    >
      <div className="flex min-h-11 items-center justify-between gap-3 border-b border-rule bg-paper px-3 sm:px-4">
        {bar}
      </div>
      {children}
    </div>
  )
}

/** "H Halcyon · #support" — which pretend workspace, and where in it. */
export function WindowTitle({ children }: { children?: ReactNode }) {
  return (
    <span className="flex min-w-0 items-center gap-2 text-[13px]">
      <span
        aria-hidden
        className="inline-flex size-5 shrink-0 items-center justify-center rounded-[5px] bg-ink font-serif text-[12px] text-paper"
      >
        H
      </span>
      <span className="font-semibold">Halcyon</span>
      {children ? (
        <span className="flex min-w-0 items-center gap-2 text-ink-3">
          <span aria-hidden>·</span>
          <span className="truncate">{children}</span>
        </span>
      ) : null}
    </span>
  )
}

export function IconButton({ className, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-paper-sunken hover:text-ink [&_svg]:size-3.5",
        className,
      )}
      {...props}
    />
  )
}

/**
 * Live / paused / waiting for you, plus pause and replay. Anything that moves on
 * its own for more than a few seconds can be paused.
 */
export function Playback({
  playhead,
  name,
  doneLabel,
  onReplay = playhead.restart,
}: {
  playhead: Playhead
  /** Completes "Pause …" / "Replay …" for screen readers, e.g. "the race". */
  name: string
  doneLabel?: ReactNode
  /** Replay that also resets the figure’s own state; restarts the clock by default. */
  onReplay?: () => void
}) {
  const { playing, paused, waiting, done, reduced } = playhead
  const moving = !reduced && !done && !waiting

  return (
    <span className="flex shrink-0 items-center gap-2">
      <span className="hidden font-mono text-[11px] text-ink-3 sm:inline">
        {playing ? (
          <span className="inline-flex items-center gap-1.5 text-signal">
            <span className="live-dot size-1.5 rounded-full bg-signal" />
            Live
          </span>
        ) : paused && moving ? (
          "Paused"
        ) : waiting ? (
          "Your turn"
        ) : done ? (
          doneLabel
        ) : null}
      </span>
      <span className="flex items-center">
        {moving ? (
          <IconButton
            onClick={playhead.togglePause}
            aria-label={paused ? `Play ${name}` : `Pause ${name}`}
          >
            {paused ? <PlayIcon strokeWidth={2} /> : <PauseIcon strokeWidth={2} />}
          </IconButton>
        ) : null}
        <IconButton onClick={onReplay} aria-label={`Replay ${name}`}>
          <RotateCcwIcon strokeWidth={2} />
        </IconButton>
      </span>
    </span>
  )
}

/** Mono, uppercase, tracked: the label above a column inside a figure. */
export function PaneLabel({ className, ...props }: ComponentProps<"p">) {
  return (
    <p
      className={cn("font-mono text-[10px] tracking-[0.08em] text-ink-3 uppercase", className)}
      {...props}
    />
  )
}
