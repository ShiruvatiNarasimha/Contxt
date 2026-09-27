// Page chrome for the product app: the product UI scale (14px base, 13px dense, 12px
// meta), serif page titles, hairline structure. Server-safe; no hooks.
import type { ComponentProps, ReactNode } from "react"

import { cn } from "@/lib/utils"

export function PageBody({
  className,
  wide = false,
  ...props
}: ComponentProps<"div"> & { wide?: boolean }) {
  return (
    <div
      className={cn(
        "mx-auto w-full px-4 pt-6 pb-16 sm:px-6 lg:px-8 lg:pt-8",
        wide ? "max-w-[1400px]" : "max-w-[1160px]",
        className,
      )}
      {...props}
    />
  )
}

export function PageHeader({
  title,
  description,
  eyebrow,
  actions,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  eyebrow?: ReactNode
  actions?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn("flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", className)}
    >
      <div className="min-w-0">
        {eyebrow ? (
          <p className="mb-2 font-mono text-[11px] tracking-[0.08em] text-ink-3 uppercase">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="font-serif text-[1.75rem] leading-[1.1] tracking-[-0.015em] text-ink sm:text-[2rem]">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 max-w-[62ch] text-[15px] leading-relaxed text-ink-2">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  )
}

/** Mono, uppercase, tracked: the label above a group. */
export function Label({ className, ...props }: ComponentProps<"p">) {
  return (
    <p
      className={cn("font-mono text-[11px] tracking-[0.08em] text-ink-3 uppercase", className)}
      {...props}
    />
  )
}

export function Panel({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      className={cn("rounded-lg border border-rule bg-paper-raised text-sm text-ink", className)}
      {...props}
    />
  )
}

export function PanelHeader({
  title,
  meta,
  action,
  className,
}: {
  title: ReactNode
  meta?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        "flex min-h-11 items-center justify-between gap-3 border-b border-rule px-4 py-2",
        className,
      )}
    >
      <div className="flex min-w-0 items-baseline gap-2.5">
        <h2 className="truncate text-[13px] font-semibold text-ink">{title}</h2>
        {meta ? <span className="truncate font-mono text-[11px] text-ink-3">{meta}</span> : null}
      </div>
      {action ? <div className="flex shrink-0 items-center gap-1">{action}</div> : null}
    </div>
  )
}

export function Pill({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode
  tone?: "neutral" | "signal" | "ok" | "ink" | "muted"
  className?: string
}) {
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 rounded-full border px-2 font-mono text-[10px] tracking-[0.05em] whitespace-nowrap uppercase",
        tone === "neutral" && "border-rule-strong text-ink-3",
        tone === "muted" && "border-transparent bg-paper-sunken text-ink-3",
        tone === "signal" && "border-transparent bg-signal-soft text-signal",
        tone === "ok" && "border-ok/30 text-ok",
        tone === "ink" && "border-transparent bg-ink text-paper",
        className,
      )}
    >
      {children}
    </span>
  )
}

export function Dot({
  tone = "ok",
  live = false,
  className,
}: {
  tone?: "ok" | "signal" | "muted" | "ink"
  live?: boolean
  className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-1.5 shrink-0 rounded-full",
        tone === "ok" && "bg-ok text-ok",
        tone === "signal" && "bg-signal text-signal",
        tone === "muted" && "bg-rule-strong text-rule-strong",
        tone === "ink" && "bg-ink text-ink",
        live && "live-dot",
        className,
      )}
    />
  )
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded border border-rule-strong bg-paper px-1 font-mono text-[10px] text-ink-3",
        className,
      )}
    >
      {children}
    </kbd>
  )
}
