import { CheckIcon } from "lucide-react"
import { AnimatePresence, m } from "motion/react"
import { useLayoutEffect, useRef } from "react"

import { cn } from "@/lib/utils"

import type { Approval } from "./conversation"
import { STAGE_TITLES, type InspectorLine, type Scenario } from "./scenarios"
import type { Frame, Status } from "./timeline"
import { ToolIcon } from "./tool-icon"

function formatMs(ms: number) {
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`
}

export function Inspector({
  scenario,
  frame,
  approval,
}: {
  scenario: Scenario
  frame: Frame
  approval: Approval
}) {
  const firstName = scenario.asker.name.split(" ")[0]
  const total = scenario.stages.reduce((sum, stage) => sum + stage.ms, 0)
  const started = frame.stages.some((s) => s !== "pending")

  // Keep the stage that is working (or, at the end, the last one) in view.
  const list = useRef<HTMLOListElement>(null)
  const active = frame.stages.indexOf("active")
  const focus = frame.done ? scenario.stages.length - 1 : active
  useLayoutEffect(() => {
    const el = list.current
    if (!el) return
    if (focus < 0) {
      el.scrollTop = 0
      return
    }
    const item = el.children[focus] as HTMLElement | undefined
    if (!item) return
    // The list is the item's offset parent, so offsetTop is in the same units as scrollTop,
    // even while the hero is scaled with `zoom` (screen-pixel rects would drift by the zoom).
    const top = item.offsetTop
    if (top + 96 > el.scrollTop + el.clientHeight || top < el.scrollTop) {
      const instant = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      el.scrollTo({ top: Math.max(0, top - 72), behavior: instant ? "auto" : "smooth" })
    }
  }, [focus, approval, scenario.id])

  return (
    <div className="flex h-full min-h-0 flex-col bg-paper">
      <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-rule px-4">
        <span className="text-[13px] font-semibold">Inside Muse</span>
        {frame.done ? (
          <span className="font-mono text-[11px] text-ink-3 tabular-nums">
            {formatMs(total)} on our side
          </span>
        ) : started ? (
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-signal">
            <span className="live-dot size-1.5 rounded-full bg-signal" />
            Live
          </span>
        ) : (
          <span className="font-mono text-[11px] text-ink-3">Waiting</span>
        )}
      </div>

      <p className="shrink-0 border-b border-rule px-4 py-3 text-xs leading-relaxed text-ink-3">
        What runs on our side for this question. {firstName} never sees this panel; it’s here so you
        can.
      </p>

      <ol ref={list} className="relative scrollbar-hidden min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {scenario.stages.map((stage, i) => {
          const status = frame.stages[i]
          const progress = frame.stageProgress[i]
          const last = i === scenario.stages.length - 1
          const lines: InspectorLine[] =
            stage.key === "act" && approval === "done"
              ? [
                  ...stage.lines.slice(0, 1),
                  {
                    kind: "note",
                    text: `Approved by ${firstName}. Run once by the executor (key act_7Q2F), logged to the audit trail.`,
                    tone: "ok",
                  },
                ]
              : stage.key === "act" && approval === "dismissed"
                ? [
                    ...stage.lines.slice(0, 1),
                    {
                      kind: "note",
                      text: `Dismissed by ${firstName}. Nothing ran.`,
                      tone: "muted",
                    },
                  ]
                : stage.lines
          return (
            <li key={stage.key} className="relative flex gap-3 pb-4">
              {!last ? (
                <span
                  aria-hidden
                  className={cn(
                    "absolute top-5 bottom-0 left-[9px] w-px transition-colors duration-500",
                    status === "done" ? "bg-ink/25" : "bg-rule",
                  )}
                />
              ) : null}
              <StageMark status={status} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <span
                    className={cn(
                      "text-[13px] font-medium transition-colors",
                      status === "pending" ? "text-ink-3" : "text-ink",
                    )}
                  >
                    <span className="mr-1.5 font-mono text-[11px] text-ink-3 tabular-nums">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    {STAGE_TITLES[stage.key]}
                  </span>
                  <span className="font-mono text-[11px] text-ink-3 tabular-nums">
                    {status === "done" ? formatMs(stage.ms) : status === "active" ? "…" : ""}
                  </span>
                </div>
                <AnimatePresence initial={false}>
                  {status !== "pending" ? (
                    <m.div
                      key="body"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      transition={{ duration: 0.28, ease: [0.2, 0.7, 0.2, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="space-y-1.5 pt-2">
                        {lines.map((line, li) => (
                          <Line key={li} line={line} progress={progress} />
                        ))}
                      </div>
                    </m.div>
                  ) : null}
                </AnimatePresence>
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

function StageMark({ status }: { status: Status }) {
  return (
    <span
      className={cn(
        "relative z-10 mt-px inline-flex size-[19px] shrink-0 items-center justify-center rounded-full border transition-colors duration-300",
        status === "done" && "border-ink bg-ink text-paper",
        status === "active" && "border-signal bg-paper-raised text-signal",
        status === "pending" && "border-rule-strong bg-paper",
      )}
    >
      {status === "done" ? (
        <CheckIcon aria-hidden className="size-3" strokeWidth={3} />
      ) : status === "active" ? (
        <span className="live-dot size-1.5 rounded-full bg-signal" />
      ) : null}
    </span>
  )
}

function Line({ line, progress }: { line: InspectorLine; progress: number }) {
  switch (line.kind) {
    case "kv":
      return (
        <div className="grid grid-cols-[6.5rem_1fr] gap-2 text-xs leading-5">
          <span className="text-ink-3">{line.k}</span>
          <span className="text-ink-2">{line.v}</span>
        </div>
      )
    case "note":
      return (
        <p
          className={cn(
            "text-xs leading-5",
            line.tone === "signal" && "text-signal",
            line.tone === "ok" && "text-ok",
            line.tone === "muted" && "text-ink-3",
            !line.tone && "text-ink-2",
          )}
        >
          {line.text}
        </p>
      )
    case "count":
      return (
        <div>
          <div className="grid grid-cols-3 gap-2">
            {line.items.map((item) => (
              <div
                key={item.label}
                className="rounded-md border border-rule bg-paper-raised px-2 py-1.5"
              >
                <div className="font-mono text-[15px] leading-5 text-ink tabular-nums">
                  {Math.round(item.n * progress)}
                </div>
                <div className="text-[11px] text-ink-3">{item.label}</div>
              </div>
            ))}
          </div>
          <p
            className={cn(
              "mt-1.5 font-mono text-[11px] text-ink-2 transition-opacity duration-300",
              progress < 1 && "opacity-0",
            )}
          >
            → {line.result}
          </p>
        </div>
      )
    case "score":
      return (
        <div className="grid grid-cols-[minmax(0,1fr)_4.5rem_2rem] items-center gap-2 text-xs leading-5">
          <span className="flex min-w-0 items-center gap-1.5 text-ink-2">
            <ToolIcon tool={line.tool} className="size-3" />
            <span className="truncate">{line.label}</span>
          </span>
          <span className="h-1 overflow-hidden rounded-full bg-rule">
            <span
              className="block h-full rounded-full bg-ink transition-[width] duration-300 ease-out"
              style={{ width: `${Math.round(line.score * progress * 100)}%` }}
            />
          </span>
          <span className="text-right font-mono text-[11px] text-ink-3 tabular-nums">
            {(line.score * progress).toFixed(2)}
          </span>
        </div>
      )
  }
}
