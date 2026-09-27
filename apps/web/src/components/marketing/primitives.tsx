import { ArrowRightIcon } from "lucide-react"
import type { ComponentProps, ReactNode } from "react"

import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import type { Person, Tone } from "./demo-data"

export function Container({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("mx-auto w-full max-w-[1240px] px-5 sm:px-8 lg:px-10", className)}
      {...props}
    />
  )
}

/** "02 —— How it works". Numbered like chapters, because the page reads like one. */
export function SectionLabel({ index, children }: { index: string; children: ReactNode }) {
  return (
    <p className="flex items-center gap-3 font-mono text-xs tracking-[0.08em] uppercase">
      <span className="text-ink tabular-nums">{index}</span>
      <span aria-hidden className="h-px w-6 bg-rule-strong" />
      <span className="text-ink-3">{children}</span>
    </p>
  )
}

/**
 * The primary call to action. Ink button with a faint top highlight; on hover
 * the arrow nudges forward and a single sheen crosses it; on press it gives a
 * little. All motion is transform/opacity and stops under reduced motion.
 */
export function CtaLink({
  className,
  children,
  size = "lg",
  ...props
}: ComponentProps<"a"> & { size?: "sm" | "lg" }) {
  return (
    <a
      className={cn(
        "group/cta relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-md bg-ink font-medium text-paper",
        "shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_1px_2px_rgb(21_20_18/0.24),0_8px_20px_-10px_rgb(21_20_18/0.5)]",
        "transition-[transform,box-shadow] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100",
        size === "lg" ? "h-11 px-5 text-[15px]" : "h-9 px-3.5 text-sm",
        className,
      )}
      {...props}
    >
      <span className="relative">{children}</span>
      <ArrowRightIcon
        aria-hidden
        strokeWidth={2}
        className="relative size-4 transition-transform duration-200 ease-out group-hover/cta:translate-x-0.5 motion-reduce:transition-none"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 -left-2/3 w-1/2 -skew-x-12 bg-linear-to-r from-transparent via-white/20 to-transparent transition-[left] duration-700 ease-out group-hover/cta:left-[130%] motion-reduce:hidden"
      />
    </a>
  )
}

export function GhostLink({ className, ...props }: ComponentProps<"a">) {
  return (
    <a
      className={cn(
        "inline-flex h-11 items-center justify-center gap-2 rounded-md border border-rule-strong bg-paper-raised px-5 text-[15px] font-medium text-ink",
        "transition-[border-color,transform] duration-150 ease-out hover:border-ink-3 active:scale-[0.97] motion-reduce:active:scale-100",
        className,
      )}
      {...props}
    />
  )
}

export function TextLink({ className, ...props }: ComponentProps<"a">) {
  return (
    <a
      className={cn(
        "underline decoration-rule-strong decoration-1 underline-offset-[5px] transition-colors hover:decoration-signal",
        className,
      )}
      {...props}
    />
  )
}

const toneClass: Record<Tone, string> = {
  sand: "bg-tone-sand",
  sage: "bg-tone-sage",
  rose: "bg-tone-rose",
  slate: "bg-tone-slate",
  wheat: "bg-tone-wheat",
}

export function PersonAvatar({ person, size = "md" }: { person: Person; size?: "sm" | "md" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-[5px] font-medium text-ink-2",
        toneClass[person.tone],
        size === "md" ? "size-8 text-[11px]" : "size-5 text-[9px]",
      )}
    >
      {person.initials}
    </span>
  )
}

export function MuseAvatar({ size = "md" }: { size?: "sm" | "md" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-[5px] bg-ink font-serif text-paper italic",
        size === "md" ? "size-8 text-[17px]" : "size-5 text-[12px]",
      )}
    >
      m
    </span>
  )
}

/**
 * A window onto the product: title bar in mono, content, optional footer, and
 * an editorial caption ("Fig. 2 — …") underneath. The page numbers its figures
 * like a paper would; the captions say what is being shown in plain words.
 */
export function Frame({
  title,
  meta,
  children,
  footer,
  figure,
  caption,
  className,
  panelClassName,
}: {
  title: ReactNode
  meta?: ReactNode
  children: ReactNode
  footer?: ReactNode
  figure?: string
  caption?: ReactNode
  className?: string
  panelClassName?: string
}) {
  return (
    <figure className={cn("reveal", className)}>
      <div
        className={cn(
          "overflow-hidden rounded-lg border border-rule bg-paper-raised text-[13px] leading-normal text-ink",
          panelClassName,
        )}
      >
        <div className="flex items-center justify-between gap-4 border-b border-rule px-4 py-2.5 font-mono text-xs">
          <span className="truncate text-ink-2">{title}</span>
          {meta ? <span className="shrink-0 text-ink-3">{meta}</span> : null}
        </div>
        {children}
        {footer ? (
          <div className="border-t border-rule px-4 py-2.5 font-mono text-xs text-ink-3">
            {footer}
          </div>
        ) : null}
      </div>
      {caption ? (
        <figcaption className="mt-3 max-w-[48ch] font-mono text-xs leading-relaxed text-ink-3">
          {figure ? <span className="text-ink-2">Fig. {figure} — </span> : null}
          {caption}
        </figcaption>
      ) : null}
    </figure>
  )
}

/** The editorial caption under a figure, for figures that bring their own window. */
export function FigCaption({
  figure,
  children,
  className,
}: {
  figure?: string
  children: ReactNode
  className?: string
}) {
  return (
    <figcaption
      className={cn("mt-4 max-w-[64ch] font-mono text-xs leading-relaxed text-ink-3", className)}
    >
      {figure ? <span className="text-ink-2">Fig. {figure} — </span> : null}
      {children}
    </figcaption>
  )
}

export function MessageMeta({
  name,
  time,
  app = false,
}: {
  name: string
  time: string
  app?: boolean
}) {
  return (
    <p className="flex items-center gap-2 leading-5">
      <span className="text-[13px] font-semibold text-ink">{name}</span>
      {app ? <Tag>App</Tag> : null}
      <span className="font-mono text-[11px] text-ink-3 tabular-nums">{time}</span>
    </p>
  )
}

export function Mention({ children }: { children: ReactNode }) {
  return <span className="rounded-[3px] bg-signal-soft px-1 text-signal">{children}</span>
}

/** Looks like a button inside a product mock, but isn't one: not focusable, no role. */
export function MockButton({
  children,
  variant = "default",
}: {
  children: ReactNode
  variant?: "default" | "outline" | "ghost"
}) {
  return (
    <span
      className={cn(
        buttonVariants({ variant, size: "xs" }),
        "pointer-events-none h-7 rounded-[5px] px-2.5 text-xs select-none",
        variant === "outline" && "bg-transparent shadow-none",
      )}
    >
      {children}
    </span>
  )
}

export function Tag({
  children,
  tone = "neutral",
}: {
  children: ReactNode
  tone?: "neutral" | "signal" | "ok"
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-px font-mono text-[10px] tracking-[0.06em] uppercase",
        tone === "neutral" && "border-rule-strong text-ink-3",
        tone === "signal" && "border-transparent bg-signal-soft text-signal",
        tone === "ok" && "border-ok/30 text-ok",
      )}
    >
      {children}
    </span>
  )
}
