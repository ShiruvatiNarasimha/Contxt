"use client"

import { CheckIcon } from "lucide-react"
import { useRef } from "react"

import { cn } from "@/lib/utils"

import { ToolIcon } from "../../live-demo/tool-icon"
import { usePlayhead } from "../use-playhead"

// Dana leaves #deal-acme on Thursday afternoon; within a minute her next answer
// no longer draws on it. Nothing is re-indexed: only her access is rebuilt.
const steps = [
  { time: "14:02:10", text: "Dana leaves #deal-acme", where: "in Slack" },
  { time: "14:02:11", text: "Luno hears about it", where: "Slack event" },
  { time: "14:02:40", text: "Dana’s access is rebuilt", where: "nothing re-indexed" },
  { time: "14:03:05", text: "Dana asks about Acme; #deal-acme isn’t used", where: "next answer" },
]

const STEP_MS = 650
const START = 300
const END = START + steps.length * STEP_MS

/** Plays once when it comes on screen; under reduced motion it’s simply complete. */
export function Revocation() {
  const root = useRef<HTMLOListElement>(null)
  const playhead = usePlayhead(root, END)
  const reached = Math.min(steps.length, Math.floor((playhead.t - START) / STEP_MS) + 1)

  return (
    <ol ref={root} className="relative space-y-3">
      <span aria-hidden className="absolute top-2 bottom-2 left-[5px] w-px bg-rule" />
      <span
        aria-hidden
        className="absolute top-2 left-[5px] w-px bg-ok transition-[height] duration-500 ease-out"
        style={{ height: `calc(${Math.max(0, reached - 1) / (steps.length - 1)} * (100% - 1rem))` }}
      />
      {steps.map((step, i) => {
        const on = i < reached
        const last = i === steps.length - 1
        return (
          <li key={step.time} className="relative flex items-start gap-3 pl-0">
            <span
              className={cn(
                "relative z-10 mt-1 inline-flex size-[11px] shrink-0 items-center justify-center rounded-full border transition-colors duration-300",
                on ? "border-ok bg-ok" : "border-rule-strong bg-paper-sunken",
              )}
            >
              {on && last ? (
                <CheckIcon aria-hidden className="size-2 text-paper-raised" strokeWidth={4} />
              ) : null}
            </span>
            <span
              className={cn(
                "grid min-w-0 flex-1 gap-x-4 transition-opacity duration-300 sm:grid-cols-[4.5rem_minmax(0,1fr)_auto]",
                on ? "opacity-100" : "opacity-40",
              )}
            >
              <time className="font-mono text-[11px] leading-5 text-ink-3 tabular-nums">
                {step.time}
              </time>
              <span className={cn("text-[13px] leading-5", last ? "text-ink" : "text-ink-2")}>
                {i === 0 ? <ToolIcon tool="slack" className="mr-1.5 inline size-3" /> : null}
                {step.text}
              </span>
              <span className="font-mono text-[11px] leading-5 text-ink-3">{step.where}</span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}
