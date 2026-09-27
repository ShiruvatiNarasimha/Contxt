"use client"

import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m } from "motion/react"
import { useRef, useState, type ReactNode } from "react"

import { cn } from "@/lib/utils"

import { Playback } from "../chrome"
import { useFollow } from "../use-follow"
import { usePlayhead } from "../use-playhead"
import { TERMINAL_GATE, terminal, terminalAt, terminalEnd, type Choice } from "./surfaces-script"

const ease = [0.2, 0.7, 0.2, 1] as const
const enter = {
  initial: { opacity: 0, y: 4 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.2, ease },
}

const options: { value: Exclude<Choice, null>; label: string }[] = [
  { value: "yes", label: "Yes, for this session" },
  { value: "no", label: "No" },
]

/**
 * Leo asks his coding assistant about the edge proxy. The assistant reaches Muse
 * over MCP, asks before using it, and every tool call runs with Leo’s permissions.
 */
export function TerminalApp() {
  const root = useRef<HTMLDivElement>(null)
  const pane = useRef<HTMLDivElement>(null)
  const [choice, setChoice] = useState<Choice>(null)
  const [highlight, setHighlight] = useState(0)
  const playhead = usePlayhead(
    root,
    terminalEnd(choice),
    choice === null ? TERMINAL_GATE : undefined,
  )
  const f = terminalAt(playhead.t, choice)
  const follow = useFollow(pane, `${playhead.t}-${choice}`)

  function replay() {
    setChoice(null)
    setHighlight(0)
    follow.reset()
    playhead.restart()
  }

  const offsets = terminal.answer.map((_, i) => terminal.answer.slice(0, i).join("").length)
  const paragraphs = terminal.answer.map((p, i) =>
    p.slice(0, Math.max(0, f.answerChars - offsets[i])),
  )
  const typing = terminal.prompt.slice(0, f.typed)
  const idle = !f.submitted || f.done

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        {/* A terminal is dark on any theme; the scoped .dark flips every token inside it. */}
        <div
          ref={root}
          className="dark overflow-hidden rounded-lg border border-rule bg-background font-mono text-[12.5px] leading-[1.65] text-foreground shadow-[0_1px_2px_rgb(21_20_18/0.1),0_28px_72px_-36px_rgb(21_20_18/0.5)]"
        >
          <div className="flex h-9 items-center justify-between gap-3 border-b border-rule px-3">
            <span aria-hidden className="flex w-20 gap-1.5">
              {[0, 1, 2].map((dot) => (
                <span key={dot} className="size-3 rounded-full bg-rule-strong" />
              ))}
            </span>
            <span className="truncate text-xs text-ink-3">edge-proxy — claude — 96×30</span>
            <span className="flex w-20 justify-end font-sans">
              <Playback playhead={playhead} name="the terminal session" onReplay={replay} />
            </span>
          </div>

          <div
            ref={pane}
            onScroll={follow.onScroll}
            className="scrollbar-hidden h-[26.5rem] overflow-y-auto overscroll-contain px-4 pt-3 pb-4"
          >
            <p>
              <span className="text-ok">{terminal.cwd}</span> <span className="text-ink-3">❯</span>{" "}
              claude
            </p>
            <div className="mt-2 w-fit max-w-full rounded-md border border-rule px-3 py-2">
              <p>
                <span className="text-signal">✻</span> claude <span className="text-ink-3">·</span>{" "}
                <span className="text-ink-2">{terminal.cwd}</span>
              </p>
              <p className="text-ink-3">
                MCP: <span className="text-ok">●</span> muse, signed in as {terminal.who.name}
              </p>
            </div>

            {f.submitted ? (
              <m.p {...enter} className="mt-4 text-ink">
                <span className="text-ink-3">&gt;</span> {terminal.prompt}
              </m.p>
            ) : null}

            {f.intro ? <Line dot="text-ink-2">{terminal.intro}</Line> : null}

            <AnimatePresence initial={false}>
              {f.asking ? (
                <m.div
                  key="ask"
                  {...enter}
                  exit={{ opacity: 0 }}
                  className="mt-3 rounded-md border border-rule-strong px-3 py-2.5"
                >
                  <p className="text-ink">
                    Allow <span className="text-signal">muse</span> to search Halcyon’s memory?
                  </p>
                  <p className="text-ink-3">
                    Tool calls run as {terminal.who.name}, with Leo’s permissions and nobody else’s.
                  </p>
                  <div role="group" aria-label="Allow the Muse tools" className="mt-2 grid">
                    {options.map((option, i) => (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => setChoice(option.value)}
                        onMouseEnter={() => setHighlight(i)}
                        onFocus={() => setHighlight(i)}
                        className={cn(
                          "w-fit rounded-sm text-left transition-colors",
                          highlight === i ? "text-signal" : "text-ink-2 hover:text-ink",
                        )}
                      >
                        <span aria-hidden className="inline-block w-4">
                          {highlight === i ? "❯" : ""}
                        </span>
                        {i + 1}. {option.label}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1.5 text-[11px] text-ink-3">
                    {playhead.waiting ? "Your turn: pick an option" : "Waiting for Leo"}
                  </p>
                </m.div>
              ) : null}
            </AnimatePresence>

            {f.choice ? (
              <m.p {...enter} className="mt-1 pl-4 text-ink-3">
                <Elbow />
                {f.choice === "yes" ? "Allowed for this session" : "Not allowed"}
              </m.p>
            ) : null}

            {terminal.calls.map((call, i) =>
              f.calls[i] === "pending" ? null : (
                <m.div key={call.name} {...enter}>
                  <Line dot={f.calls[i] === "done" ? "text-ok" : "text-signal"}>
                    <span className="font-medium text-ink">{call.name}</span>{" "}
                    <span className="text-ink-3">(MCP)({call.args})</span>
                  </Line>
                  <p className="pl-4 text-ink-3">
                    <Elbow />
                    {f.calls[i] === "done" ? (
                      call.result
                    ) : (
                      <span className="shimmer-text">Running…</span>
                    )}
                  </p>
                </m.div>
              ),
            )}

            {f.answerChars > 0 ? (
              <Line dot="text-ink">
                <span className="block space-y-2 text-ink-2">
                  {paragraphs.map((text, i) =>
                    text ? (
                      <span key={i} className="block">
                        {text}
                        {f.streaming && i === paragraphs.findLastIndex(Boolean) ? (
                          <span className="ml-0.5 inline-block h-[1.05em] w-0.5 translate-y-[0.2em] animate-pulse bg-signal" />
                        ) : null}
                      </span>
                    ) : null,
                  )}
                </span>
              </Line>
            ) : null}
            {f.sources ? (
              <m.p {...enter} className="mt-2 pl-4 text-ink-3">
                {terminal.sources}
              </m.p>
            ) : null}
            {f.declined ? <Line dot="text-ink">{terminal.declined}</Line> : null}
          </div>

          <div className="border-t border-rule px-4 pt-2.5 pb-2">
            <p className="flex min-h-8 items-center rounded-md border border-rule-strong px-3 py-1">
              <span className="mr-2 text-ink-3">&gt;</span>
              <span className="min-w-0 truncate">{typing}</span>
              {idle || typing ? (
                <span
                  aria-hidden
                  className="ml-px inline-block h-[1.1em] w-[0.55em] translate-y-[0.05em] animate-pulse bg-ink-2"
                />
              ) : null}
            </p>
            <p className="mt-1.5 flex justify-between gap-3 text-[11px] text-ink-3">
              <span className="truncate">⏵⏵ muse (MCP) · as {terminal.who.name}</span>
              <span className="hidden shrink-0 sm:inline">? for shortcuts</span>
            </p>
          </div>
        </div>
      </MotionConfig>
    </LazyMotion>
  )
}

function Line({ dot, children }: { dot: string; children: ReactNode }) {
  return (
    <m.div {...enter} className="mt-3 flex gap-2">
      <span aria-hidden className={cn("shrink-0", dot)}>
        ●
      </span>
      <span className="min-w-0">{children}</span>
    </m.div>
  )
}

/** The little ⎿ under a tool call, drawn with borders so every font renders it. */
function Elbow() {
  return (
    <span
      aria-hidden
      className="mr-2 inline-block h-2.5 w-2 -translate-y-1 border-b border-l border-ink-3/70"
    />
  )
}
