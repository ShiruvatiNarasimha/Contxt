"use client"

import { CheckIcon, ClockIcon, FastForwardIcon, UsersIcon } from "lucide-react"
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m } from "motion/react"
import { useRef, useState, type ReactNode, type RefObject, type UIEventHandler } from "react"

import { cn } from "@/lib/utils"

import { people, type Person } from "../../demo-data"
import { Answer, StepList } from "../../live-demo/conversation"
import { ToolIcon } from "../../live-demo/tool-icon"
import { Mention, MessageMeta, MuseAvatar, PersonAvatar } from "../../primitives"
import { DemoWindow, Playback, WindowTitle } from "../chrome"
import { useFollow } from "../use-follow"
import { usePlayhead } from "../use-playhead"
import {
  MUSE_ANSWER_S,
  MUSE_WORKED_S,
  RACE_END,
  around,
  aroundQuestion,
  channel,
  formatClock,
  formatElapsed,
  museAnswer,
  museQuestion,
  museSources,
  museSteps,
  opensPlace,
  raceAt,
  type RaceFrame,
} from "./race-script"

const enter = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.28, ease: [0.2, 0.7, 0.2, 1] as const },
}

export function Race() {
  const root = useRef<HTMLDivElement>(null)
  const musePane = useRef<HTMLDivElement>(null)
  const aroundPane = useRef<HTMLDivElement>(null)

  const playhead = usePlayhead(root, RACE_END)
  const f = raceAt(playhead.t)
  const [stepsOpen, setStepsOpen] = useState(false)
  const museFollow = useFollow(musePane, playhead.t)
  const aroundFollow = useFollow(aroundPane, playhead.t)

  function replay() {
    museFollow.reset()
    aroundFollow.reset()
    setStepsOpen(false)
    playhead.restart()
  }

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <div ref={root}>
          <DemoWindow
            bar={
              <>
                <WindowTitle>Thu, Sep 24</WindowTitle>
                <span className="flex items-center gap-2 sm:gap-3">
                  <SimClock f={f} />
                  <Playback playhead={playhead} name="the race" onReplay={replay} />
                </span>
              </>
            }
          >
            {/* Muse first in reading order (and on phones, where it finishes while you watch);
                on wider screens the old way sits on the left, like a before and after. */}
            <div className="grid md:grid-cols-2">
              <Lane
                label="Asking Muse"
                hint={`One question in #${channel}`}
                mark={<MuseAvatar size="sm" />}
                pane={musePane}
                onScroll={museFollow.onScroll}
                className="md:order-2 md:border-l md:border-rule"
                stats={
                  <Stats
                    time={formatElapsed(f.muse.elapsed)}
                    interrupted={[]}
                    settled={f.muse.answered}
                  />
                }
              >
                <MuseLane
                  f={f}
                  stepsOpen={stepsOpen}
                  onToggleSteps={() => setStepsOpen((open) => !open)}
                />
              </Lane>
              <Lane
                label="Asking around"
                hint={`#${channel}, then DMs, then whoever’s free`}
                mark={
                  <span className="inline-flex size-5 items-center justify-center rounded-[5px] bg-paper-sunken text-ink-2">
                    <UsersIcon aria-hidden className="size-3" strokeWidth={2} />
                  </span>
                }
                pane={aroundPane}
                onScroll={aroundFollow.onScroll}
                className="border-t border-rule md:order-1 md:border-t-0"
                stats={
                  <Stats
                    time={formatElapsed(f.around.elapsed)}
                    interrupted={f.around.interrupted}
                    settled={f.around.answered}
                  />
                }
              >
                <AroundLane f={f} />
              </Lane>
            </div>
          </DemoWindow>
        </div>
      </MotionConfig>
    </LazyMotion>
  )
}

function SimClock({ f }: { f: RaceFrame }) {
  const seconds = !f.fastForward && !f.around.answered
  const ss = String(Math.floor(f.sim) % 60).padStart(2, "0")
  return (
    <span className="flex items-center gap-2 font-mono tabular-nums">
      <AnimatePresence initial={false}>
        {f.fastForward ? (
          <m.span
            key="ff"
            initial={{ opacity: 0, x: 4 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="inline-flex items-center gap-1 text-[11px] text-signal"
          >
            <FastForwardIcon aria-hidden className="size-3" strokeWidth={2} />
            <span className="hidden sm:inline">Fast-forward</span>
          </m.span>
        ) : null}
      </AnimatePresence>
      <span
        className="inline-flex h-7 items-center rounded-md border border-rule bg-paper-raised px-2 text-[13px] text-ink"
        aria-label={`Simulated time ${formatClock(f.sim, false)}`}
      >
        {formatClock(f.sim, false)}
        {seconds ? <span className="text-ink-3">:{ss}</span> : null}
      </span>
    </span>
  )
}

function Lane({
  label,
  hint,
  mark,
  pane,
  onScroll,
  stats,
  className,
  children,
}: {
  label: string
  hint: string
  mark: ReactNode
  pane: RefObject<HTMLDivElement | null>
  onScroll: UIEventHandler<HTMLDivElement>
  stats: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <section aria-label={label} className={cn("flex min-w-0 flex-col", className)}>
      <div className="flex h-12 shrink-0 items-center gap-2.5 border-b border-rule px-4">
        {mark}
        <span className="min-w-0">
          <span className="block text-[13px] leading-4 font-semibold">{label}</span>
          <span className="block truncate text-[11px] leading-4 text-ink-3">{hint}</span>
        </span>
      </div>
      <div
        ref={pane}
        onScroll={onScroll}
        className="scrollbar-hidden h-84 overflow-y-auto overscroll-contain px-4 py-4 sm:h-108"
      >
        <ol className="space-y-4">{children}</ol>
      </div>
      {stats}
    </section>
  )
}

function Stats({
  time,
  interrupted,
  settled,
}: {
  time: string
  interrupted: Person[]
  settled: boolean
}) {
  return (
    <dl className="grid shrink-0 grid-cols-2 border-t border-rule bg-paper">
      <div className="px-4 py-3">
        <dt className="font-mono text-[10px] tracking-[0.08em] text-ink-3 uppercase">
          Time to answer
        </dt>
        <dd
          className={cn(
            "mt-2 font-serif text-[1.75rem] leading-none tracking-[-0.01em] tabular-nums transition-colors duration-300",
            settled ? "text-ink" : "text-ink-3",
          )}
        >
          {time}
        </dd>
      </div>
      <div className="border-l border-rule px-4 py-3">
        <dt className="font-mono text-[10px] tracking-[0.08em] text-ink-3 uppercase">
          People interrupted
        </dt>
        <dd className="mt-2 flex h-7 items-center gap-2.5">
          <span className="font-serif text-[1.75rem] leading-none tabular-nums">
            {interrupted.length}
          </span>
          <span className="flex gap-1">
            <AnimatePresence initial={false}>
              {interrupted.map((person) => (
                <m.span
                  key={person.name}
                  initial={{ opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ type: "spring", stiffness: 520, damping: 28 }}
                  className="inline-flex"
                  title={person.name}
                >
                  <PersonAvatar person={person} size="sm" />
                </m.span>
              ))}
            </AnimatePresence>
          </span>
        </dd>
      </div>
    </dl>
  )
}

function Message({
  author,
  time,
  children,
}: {
  author: Person
  time: string
  children: ReactNode
}) {
  return (
    <m.li {...enter} className="flex gap-3">
      <PersonAvatar person={author} />
      <div className="min-w-0">
        <MessageMeta name={author.name} time={time} />
        <p className="mt-0.5 text-sm leading-relaxed">{children}</p>
      </div>
    </m.li>
  )
}

function Outcome({ good, children }: { good?: boolean; children: ReactNode }) {
  return (
    <m.li
      {...enter}
      className={cn(
        "flex items-start gap-2 border-t border-rule pt-3 text-[13px] leading-relaxed",
        good ? "text-ink" : "text-ink-2",
      )}
    >
      {good ? (
        <CheckIcon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-ok" strokeWidth={2.5} />
      ) : (
        <ClockIcon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-ink-3" strokeWidth={2} />
      )}
      <span>{children}</span>
    </m.li>
  )
}

function MuseLane({
  f,
  stepsOpen,
  onToggleSteps,
}: {
  f: RaceFrame
  stepsOpen: boolean
  onToggleSteps: () => void
}) {
  return (
    <>
      {f.asked ? (
        <Message author={people.tom} time="10:12">
          <Mention>@Muse</Mention> {museQuestion}
        </Message>
      ) : null}

      {f.muse.thinking ? (
        <m.li {...enter} className="flex gap-3">
          <MuseAvatar />
          <div className="min-w-0 flex-1">
            <MessageMeta name="Muse" time="10:12" app />
            <StepList
              steps={museSteps}
              status={f.muse.steps}
              collapsed={f.muse.collapsed && !stepsOpen}
              canToggle={f.muse.collapsed}
              open={stepsOpen}
              summary={`Worked for ${MUSE_WORKED_S.toFixed(1)} s · 51 sources`}
              onToggle={onToggleSteps}
            />
            {f.muse.answerChars > 0 ? (
              <Answer
                blocks={museAnswer}
                chars={f.muse.answerChars}
                streaming={f.muse.streaming}
                sources={museSources}
                idPrefix="race"
              />
            ) : null}
            {f.muse.answered ? (
              <m.ol {...enter} className="mt-3 space-y-1 border-l border-rule pl-3">
                {museSources.map((source, i) => (
                  <li
                    key={source.title}
                    id={`race-src-${i + 1}`}
                    className="flex min-w-0 scroll-mt-32 items-center gap-2 font-mono text-xs leading-5 text-ink-3"
                  >
                    <span className="w-2 text-signal tabular-nums">{i + 1}</span>
                    <ToolIcon tool={source.icon} className="size-3" />
                    <span className="truncate">{source.title}</span>
                  </li>
                ))}
              </m.ol>
            ) : null}
            {f.muse.action ? (
              <m.div
                initial={{ opacity: 0, y: 8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ type: "spring", stiffness: 380, damping: 30 }}
                className="mt-3 flex items-center justify-between gap-3 rounded-md border border-rule bg-paper px-3 py-2 text-[13px]"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <ToolIcon tool="googleslides" />
                  <span className="truncate">Comment on slide 6</span>
                </span>
                <span className="shrink-0 font-mono text-[10px] tracking-[0.06em] text-ink-3 uppercase">
                  Needs approval
                </span>
              </m.div>
            ) : null}
          </div>
        </m.li>
      ) : null}

      {f.muse.action ? (
        <Outcome good>
          Answered at 10:12, in {formatElapsed(MUSE_ANSWER_S)}. Nobody interrupted, and a fix for
          the deck is waiting on Tom.
        </Outcome>
      ) : null}
    </>
  )
}

function AroundLane({ f }: { f: RaceFrame }) {
  const shown = around.slice(0, f.around.shown)
  return (
    <>
      {f.asked ? (
        <Message author={people.tom} time="10:12">
          {aroundQuestion}
        </Message>
      ) : null}

      {shown.flatMap((item) => {
        const time = formatClock(item.sim, false)
        const rows: ReactNode[] = []
        if (opensPlace.has(item.id)) {
          rows.push(
            <m.li
              key={`${item.id}-place`}
              {...enter}
              aria-hidden
              className="flex items-center gap-3 pt-1 font-mono text-[11px] text-ink-3"
            >
              <span className="h-px flex-1 bg-rule" />
              {item.place}
              <span className="h-px flex-1 bg-rule" />
            </m.li>,
          )
        }
        rows.push(
          item.author ? (
            <Message key={item.id} author={item.author} time={time}>
              {item.text}
            </Message>
          ) : (
            <m.li
              key={item.id}
              {...enter}
              className="ml-11 border-l-2 border-rule-strong pl-3 text-[13px] leading-relaxed text-ink-2"
            >
              <span className="flex items-center gap-2 font-mono text-[11px] text-ink-3 tabular-nums">
                {time}
                <span className="flex gap-1">
                  {item.tools?.map((tool) => (
                    <ToolIcon key={tool} tool={tool} className="size-3" />
                  ))}
                </span>
              </span>
              <span className="mt-0.5 block">{item.text}</span>
            </m.li>
          ),
        )
        return rows
      })}

      {f.around.waiting ? (
        <li className="flex items-center gap-2 pl-11 font-mono text-[11px] text-ink-3 tabular-nums">
          <span className="live-dot size-1.5 rounded-full bg-ink-3 text-ink-3" />
          Waiting for {f.around.waiting.on} · {formatElapsed(f.sim - f.around.waiting.since)}
        </li>
      ) : null}

      {f.around.outcome ? (
        <Outcome>
          Answered at 14:40, after {formatElapsed(f.around.elapsed)}. Three people interrupted, and
          the deck still says Sep 30.
        </Outcome>
      ) : null}
    </>
  )
}
