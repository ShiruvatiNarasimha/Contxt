"use client"

import {
  BatteryFullIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  MicIcon,
  PlusIcon,
  RotateCcwIcon,
  SignalIcon,
  VideoIcon,
  WifiIcon,
} from "lucide-react"
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m } from "motion/react"
import { useRef, useState, type ReactNode } from "react"

import { cn } from "@/lib/utils"

import { LunoAvatar } from "../../primitives"
import { useFollow } from "../use-follow"
import { usePlayhead } from "../use-playhead"
import { phone, phoneAt, phoneEnd, type FollowUpId, type Pick } from "./surfaces-script"

const bubble = {
  initial: { opacity: 0, y: 8, scale: 0.96 },
  animate: { opacity: 1, y: 0, scale: 1 },
  transition: { type: "spring", stiffness: 420, damping: 30 } as const,
}

/**
 * Marcus texting Luno from the hallway before the 10:00 call. Short answers by
 * text; the quick replies ask for what a real person would ask for next.
 */
export function PhoneApp() {
  const root = useRef<HTMLDivElement>(null)
  const pane = useRef<HTMLDivElement>(null)
  const [picks, setPicks] = useState<Pick[]>([])
  const playhead = usePlayhead(root, phoneEnd(picks))
  const f = phoneAt(playhead.t, picks)
  const follow = useFollow(pane, playhead.t)

  function ask(id: FollowUpId) {
    setPicks((current) => [...current, { id, at: playhead.t }])
  }

  function replay() {
    setPicks([])
    follow.reset()
    playhead.restart()
  }

  const lastAsk = f.followUps.length > 0 ? f.followUps.length - 1 : -1

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <div ref={root} className="flex flex-col items-center">
          <div className="w-full max-w-[19rem] rounded-[3rem] bg-ink p-2.5 shadow-[0_1px_2px_rgb(21_20_18/0.1),0_32px_64px_-28px_rgb(21_20_18/0.45)]">
            <div className="relative flex h-[37rem] flex-col overflow-hidden rounded-[2.45rem] bg-paper">
              {/* The island and status bar are the phone, not the conversation. */}
              <span
                aria-hidden
                className="absolute top-2.5 left-1/2 h-6 w-24 -translate-x-1/2 rounded-full bg-ink"
              />
              <div
                aria-hidden
                className="flex h-11 shrink-0 items-center justify-between px-7 pt-1 text-[13px] font-semibold"
              >
                <span className="tabular-nums">9:52</span>
                <span className="flex items-center gap-1">
                  <SignalIcon className="size-3.5" strokeWidth={2.5} />
                  <WifiIcon className="size-3.5" strokeWidth={2.5} />
                  <BatteryFullIcon className="size-4" strokeWidth={2} />
                </span>
              </div>

              <div className="flex shrink-0 items-start justify-between border-b border-rule px-3 pb-2">
                <span aria-hidden className="flex items-center pt-2 text-ink-2">
                  <ChevronLeftIcon className="size-5" strokeWidth={2} />
                  <span className="rounded-full bg-paper-sunken px-1.5 text-[11px] leading-4 tabular-nums">
                    3
                  </span>
                </span>
                <span className="flex flex-col items-center gap-1">
                  <LunoAvatar />
                  <span className="flex items-center text-[11px] text-ink-2">
                    Luno
                    <ChevronRightIcon aria-hidden className="size-3 text-ink-3" strokeWidth={2} />
                  </span>
                </span>
                <span aria-hidden className="pt-2 text-ink-2">
                  <VideoIcon className="size-5" strokeWidth={1.75} />
                </span>
              </div>

              <div
                ref={pane}
                onScroll={follow.onScroll}
                className="scrollbar-hidden min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-3 pb-2"
              >
                <p className="text-center text-[10px] leading-4 text-ink-3">
                  Text Message
                  <br />
                  Today 9:52
                </p>
                <div className="mt-3 flex flex-col gap-1.5 text-[14px] leading-snug">
                  <AnimatePresence initial={false}>
                    {f.asked ? (
                      <Mine key="opener" delivered={lastAsk < 0 && !f.replied}>
                        {phone.opener}
                      </Mine>
                    ) : null}
                    {f.typing ? <Typing key="typing" /> : null}
                    {f.replied ? <Theirs key="answer">{phone.answer}</Theirs> : null}
                    {f.followUps.map((followUp, i) => {
                      const script = phone.followUps.find((x) => x.id === followUp.id)
                      if (!script) return null
                      return [
                        <Mine
                          key={`${followUp.id}-ask`}
                          delivered={i === lastAsk && !followUp.replied}
                        >
                          {script.ask}
                        </Mine>,
                        followUp.typing ? <Typing key={`${followUp.id}-typing`} /> : null,
                        followUp.replied ? (
                          <Theirs key={`${followUp.id}-reply`}>
                            {script.reply.map((line) => (
                              <span key={line} className="block">
                                {line}
                              </span>
                            ))}
                          </Theirs>
                        ) : null,
                      ]
                    })}
                  </AnimatePresence>
                </div>
              </div>

              <div className="shrink-0">
                <AnimatePresence initial={false}>
                  {f.suggestions.length > 0 ? (
                    <m.div
                      key="suggestions"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 6 }}
                      transition={{ duration: 0.2 }}
                      role="group"
                      aria-label="Quick replies"
                      className="flex gap-1.5 px-3 pb-2"
                    >
                      {f.suggestions.map((id) => {
                        const script = phone.followUps.find((x) => x.id === id)
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => ask(id)}
                            className="h-8 rounded-full border border-rule-strong bg-paper-raised px-3 text-[13px] text-ink transition-[transform,background-color] duration-150 hover:bg-paper-sunken active:scale-[0.96]"
                          >
                            {script?.ask}
                          </button>
                        )
                      })}
                    </m.div>
                  ) : null}
                </AnimatePresence>
                <div aria-hidden className="flex items-center gap-2 px-3 pb-2">
                  <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-paper-sunken text-ink-2">
                    <PlusIcon className="size-4" strokeWidth={2} />
                  </span>
                  <span className="flex h-8 min-w-0 flex-1 items-center justify-between rounded-full border border-rule-strong px-3 text-[13px] text-ink-3">
                    Text Message
                    <MicIcon className="size-3.5" strokeWidth={2} />
                  </span>
                </div>
                <span aria-hidden className="mx-auto mb-2 block h-1 w-28 rounded-full bg-ink/80" />
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={replay}
            className="mt-4 inline-flex items-center gap-1.5 rounded-sm font-mono text-xs text-ink-3 transition-colors hover:text-ink"
          >
            <RotateCcwIcon aria-hidden className="size-3" strokeWidth={2} />
            Replay the texts
          </button>
        </div>
      </MotionConfig>
    </LazyMotion>
  )
}

function Mine({ delivered, children }: { delivered: boolean; children: ReactNode }) {
  return (
    <m.div {...bubble} className="ml-auto max-w-[80%] origin-bottom-right">
      <p className="rounded-[1.1rem] rounded-br-[0.35rem] bg-ink px-3 py-1.5 text-paper">
        {children}
      </p>
      {delivered ? <p className="mt-0.5 text-right text-[10px] text-ink-3">Delivered</p> : null}
    </m.div>
  )
}

function Theirs({ children }: { children: ReactNode }) {
  return (
    <m.p
      {...bubble}
      className="w-fit max-w-[84%] origin-bottom-left rounded-[1.1rem] rounded-bl-[0.35rem] bg-paper-sunken px-3 py-1.5"
    >
      {children}
    </m.p>
  )
}

function Typing() {
  return (
    <m.p
      {...bubble}
      exit={{ opacity: 0, scale: 0.9 }}
      aria-label="Luno is typing"
      className="flex w-fit origin-bottom-left gap-1 rounded-[1.1rem] rounded-bl-[0.35rem] bg-paper-sunken px-3 py-3"
    >
      {[0, 1, 2].map((dot) => (
        <span
          key={dot}
          className={cn("size-1.5 animate-pulse rounded-full bg-ink-3")}
          style={{ animationDelay: `${dot * 160}ms` }}
        />
      ))}
    </m.p>
  )
}
