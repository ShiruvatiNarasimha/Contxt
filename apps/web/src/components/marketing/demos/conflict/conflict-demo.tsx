"use client"

import { ArrowUpIcon, BadgeCheckIcon, CheckIcon } from "lucide-react"
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m } from "motion/react"
import { useRef, useState, type ReactNode } from "react"

import { cn } from "@/lib/utils"

import { people, type Person } from "../../demo-data"
import { Answer, StepList } from "../../live-demo/conversation"
import { ToolIcon } from "../../live-demo/tool-icon"
import { Mention, MessageMeta, LunoAvatar, PersonAvatar, Tag } from "../../primitives"
import { DemoWindow, PaneLabel, Playback, WindowTitle } from "../chrome"
import { useFollow } from "../use-follow"
import { usePlayhead } from "../use-playhead"
import {
  CONFLICT_END,
  GATES,
  answer,
  checks,
  conflictAt,
  followUp,
  question,
  sources,
  steps,
  type ConflictFrame,
} from "./conflict-script"

const ease = [0.2, 0.7, 0.2, 1] as const
const enter = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.28, ease },
}

export function ConflictDemo() {
  const root = useRef<HTMLDivElement>(null)
  const chat = useRef<HTMLDivElement>(null)
  const inside = useRef<HTMLDivElement>(null)

  // 0: waiting for “Ask Marcus”, 1: waiting for “Verify”, 2: free to finish.
  const [gate, setGate] = useState(0)
  const playhead = usePlayhead(root, CONFLICT_END, GATES[gate])
  const f = conflictAt(playhead.t)
  const [stepsOpen, setStepsOpen] = useState(false)
  const chatFollow = useFollow(chat, playhead.t)
  const insideFollow = useFollow(inside, playhead.t)

  function replay() {
    setGate(0)
    setStepsOpen(false)
    chatFollow.reset()
    insideFollow.reset()
    playhead.restart()
  }

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <div ref={root}>
          <DemoWindow
            bar={
              <>
                <WindowTitle>#support</WindowTitle>
                <Playback
                  playhead={playhead}
                  name="the conflict figure"
                  doneLabel="Verified"
                  onReplay={replay}
                />
              </>
            }
          >
            <div className="grid lg:h-150 lg:grid-cols-[minmax(0,1fr)_23rem]">
              <section aria-label="Conversation" className="flex min-h-0 min-w-0 flex-col">
                <div
                  ref={chat}
                  onScroll={chatFollow.onScroll}
                  className="scrollbar-hidden h-128 overflow-y-auto overscroll-contain px-4 py-5 sm:px-5 lg:h-auto lg:min-h-0 lg:flex-1"
                >
                  <Conversation
                    f={f}
                    waiting={playhead.waiting}
                    stepsOpen={stepsOpen}
                    onToggleSteps={() => setStepsOpen((open) => !open)}
                    onAsk={() => setGate(1)}
                    onVerify={() => setGate(2)}
                  />
                </div>
              </section>
              <aside
                aria-label="How Luno decided"
                className="flex min-h-0 flex-col border-t border-rule bg-paper lg:border-t-0 lg:border-l"
              >
                <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-rule px-4">
                  <span className="text-[13px] font-semibold">How Luno decided</span>
                  {f.verified ? (
                    <Tag tone="ok">Verified</Tag>
                  ) : f.agree ? (
                    <Tag tone="ok">Resolved</Tag>
                  ) : f.verdict ? (
                    <Tag>1 conflict</Tag>
                  ) : null}
                </div>
                <div
                  ref={inside}
                  onScroll={insideFollow.onScroll}
                  className="scrollbar-hidden max-h-128 overflow-y-auto overscroll-contain px-4 py-4 lg:max-h-none lg:min-h-0 lg:flex-1"
                >
                  <Inside f={f} />
                </div>
              </aside>
            </div>
          </DemoWindow>
        </div>
      </MotionConfig>
    </LazyMotion>
  )
}

function Conversation({
  f,
  waiting,
  stepsOpen,
  onToggleSteps,
  onAsk,
  onVerify,
}: {
  f: ConflictFrame
  waiting: boolean
  stepsOpen: boolean
  onToggleSteps: () => void
  onAsk: () => void
  onVerify: () => void
}) {
  return (
    <ol className="space-y-5">
      {f.asked ? (
        <Message author={people.jonah} time="10:26">
          <Mention>@Luno</Mention> {question}
        </Message>
      ) : null}

      {f.thinking ? (
        <m.li {...enter} className="flex gap-3">
          <LunoAvatar />
          <div className="min-w-0 flex-1">
            <MessageMeta name="Luno" time="10:26" app />
            <StepList
              steps={steps}
              status={f.steps}
              collapsed={f.collapsed && !stepsOpen}
              canToggle={f.collapsed}
              open={stepsOpen}
              summary="Worked for 1.8 s · 7 sources"
              onToggle={onToggleSteps}
            />
            {f.answerChars > 0 ? (
              <Answer
                blocks={answer}
                chars={f.answerChars}
                streaming={f.streaming}
                sources={sources}
                idPrefix="conflict"
              />
            ) : null}
            {f.answered ? (
              <m.ol {...enter} className="mt-3 space-y-1 border-l border-rule pl-3">
                {sources.map((source, i) => (
                  <li
                    key={source.title}
                    id={`conflict-src-${i + 1}`}
                    className="flex min-w-0 scroll-mt-32 items-center gap-2 font-mono text-xs leading-5 text-ink-3"
                  >
                    <span className="w-2 text-signal tabular-nums">{i + 1}</span>
                    <ToolIcon tool={source.icon} className="size-3" />
                    <span className="truncate">{source.title}</span>
                  </li>
                ))}
              </m.ol>
            ) : null}

            <AnimatePresence initial={false}>
              {f.askCard ? (
                <Card
                  key="ask"
                  icon={<ToolIcon tool="googledrive" />}
                  title="Ask Marcus to update the playbook"
                  target="Sales playbook 2026"
                  state={f.fixed ? "Done" : f.requested ? "Sent" : "Needs approval"}
                  preview="Your sales playbook says every trial runs 30 days. The pricing page has said 14 since Sep 3. Could you update it?"
                >
                  {f.fixed ? (
                    <Settled>Marcus updated the playbook · 10:41</Settled>
                  ) : f.editing ? (
                    <p className="flex items-center gap-2 text-[13px] text-ink-2">
                      <span className="live-dot size-1.5 rounded-full bg-signal text-signal" />
                      <span className="shimmer-text">Marcus is editing the playbook</span>
                    </p>
                  ) : f.requested ? (
                    <p className="text-[13px] text-ink-2">Sent to Marcus · 10:27</p>
                  ) : (
                    <Approve onClick={onAsk} waiting={waiting} who="Jonah">
                      Ask Marcus
                    </Approve>
                  )}
                </Card>
              ) : null}
            </AnimatePresence>

            <AnimatePresence initial={false}>
              {f.verifyCard ? (
                <Card
                  key="verify"
                  icon={<BadgeCheckIcon aria-hidden className="size-3.5" strokeWidth={2} />}
                  title="Verify this answer"
                  target="sent to Dana, who owns pricing"
                  state={f.verified ? "Verified" : "Needs Dana"}
                  preview="Q: How long is the free trial? A: 14 days. A verified answer is used first, for everyone who can see it, until it’s due for a re-check."
                >
                  {f.verified ? (
                    <Settled>Verified by Dana Whitfield · re-check Wed, Dec 23</Settled>
                  ) : (
                    <Approve onClick={onVerify} waiting={waiting} who="Dana">
                      Verify as Dana
                    </Approve>
                  )}
                </Card>
              ) : null}
            </AnimatePresence>
          </div>
        </m.li>
      ) : null}

      {f.followUp ? (
        <>
          <m.li
            {...enter}
            aria-hidden
            className="flex items-center gap-3 pt-1 font-mono text-[11px] text-ink-3"
          >
            <span className="h-px flex-1 bg-rule" />
            Direct message · Sam Ortiz
            <span className="h-px flex-1 bg-rule" />
          </m.li>
          <Message author={people.sam} time="11:02">
            {followUp}
          </Message>
        </>
      ) : null}

      {f.instant ? (
        <m.li {...enter} className="flex gap-3">
          <LunoAvatar />
          <div className="min-w-0">
            <MessageMeta name="Luno" time="11:02" app />
            <p className="mt-0.5 text-sm leading-relaxed">
              <strong className="font-semibold">14 days.</strong> Every plan starts with a 14-day
              free trial, no card required.
            </p>
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-ok/30 px-2 py-0.5 font-mono text-[11px] text-ok">
              <BadgeCheckIcon aria-hidden className="size-3" strokeWidth={2} />
              Verified by Dana Whitfield · Sep 24
            </p>
            <p className="mt-1.5 font-mono text-[11px] text-ink-3">
              From a verified answer · nothing to search · 0.2 s
            </p>
          </div>
        </m.li>
      ) : null}
    </ol>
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

function Card({
  icon,
  title,
  target,
  state,
  preview,
  children,
}: {
  icon: ReactNode
  title: string
  target: string
  state: string
  preview: string
  children: ReactNode
}) {
  return (
    <m.div
      initial={{ opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 380, damping: 30 }}
      className="mt-4 overflow-hidden rounded-lg border border-rule bg-paper-raised shadow-[0_1px_2px_rgb(21_20_18/0.05)]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-rule px-3.5 py-2">
        <span className="flex min-w-0 items-center gap-2 text-[13px]">
          <span className="shrink-0 text-ink-2">{icon}</span>
          <span className="truncate font-medium">{title}</span>
          <span className="hidden truncate text-ink-3 sm:inline">· {target}</span>
        </span>
        <span className="shrink-0 font-mono text-[10px] tracking-[0.06em] text-ink-3 uppercase">
          {state}
        </span>
      </div>
      <p className="mx-3.5 my-3 border-l-2 border-rule-strong pl-3 text-[13px] leading-relaxed text-ink-2">
        {preview}
      </p>
      <div className="flex min-h-12 items-center gap-2 border-t border-rule bg-paper px-3.5 py-2">
        <AnimatePresence mode="wait" initial={false}>
          <m.div
            key={state}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
            className="flex min-w-0 flex-1 items-center"
          >
            {children}
          </m.div>
        </AnimatePresence>
      </div>
    </m.div>
  )
}

function Approve({
  onClick,
  waiting,
  who,
  children,
}: {
  onClick: () => void
  waiting: boolean
  who: string
  children: ReactNode
}) {
  return (
    <span className="flex items-center gap-3">
      <button
        type="button"
        onClick={onClick}
        className={cn(
          "inline-flex h-8 items-center gap-1.5 rounded-md bg-ink px-3 text-[13px] font-medium text-paper transition-[transform,opacity,box-shadow] duration-150 hover:opacity-90 active:scale-[0.97]",
          waiting && "shadow-[0_0_0_4px_var(--signal-soft)]",
        )}
      >
        <ArrowUpIcon aria-hidden className="size-3.5 rotate-45" strokeWidth={2.25} />
        {children}
      </button>
      <span className="text-xs text-ink-3">
        {waiting ? `Your turn: you’re ${who}` : `Waiting for ${who}`}
      </span>
    </span>
  )
}

function Settled({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-1.5 text-[13px] text-ok">
      <CheckIcon aria-hidden className="size-3.5 shrink-0" strokeWidth={2.5} />
      {children}
    </p>
  )
}

function Inside({ f }: { f: ConflictFrame }) {
  if (!f.cards) {
    return (
      <p className="text-xs leading-relaxed text-ink-3">
        What Luno weighs before it answers. Jonah only sees the answer; this panel is for you.
      </p>
    )
  }
  const stale = f.verdict && !f.fixed
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <SourceCard
          icon={<ToolIcon tool="notion" />}
          name="Pricing · Trials"
          value="14-day trial"
          meta="Updated Thu, Sep 3 · Dana Whitfield, Marketing"
          tag={f.verdict ? <Tag tone="ok">Current</Tag> : null}
        />
        <SourceCard
          icon={<ToolIcon tool="googledrive" />}
          name="Sales playbook 2026"
          value={f.fixed ? "14-day trial" : "30-day trial"}
          struck={stale}
          meta={
            f.fixed
              ? "Updated today, 10:41 · Marcus Oyelaran, Sales"
              : "Written Thu, Mar 12 · Marcus Oyelaran, Sales"
          }
          tag={
            f.fixed ? (
              <Tag tone="ok">Fixed</Tag>
            ) : f.verdict ? (
              <Tag tone="signal">Out of date</Tag>
            ) : null
          }
        />
      </div>

      {f.checks > 0 ? (
        <div>
          <PaneLabel className="mb-2">Checks</PaneLabel>
          <ul className="space-y-2">
            {checks.slice(0, f.checks).map((check, i) => (
              <m.li
                key={check.label}
                {...enter}
                className="grid grid-cols-[4.75rem_minmax(0,1fr)] gap-2 text-xs leading-5"
              >
                <span className="text-ink-3">{check.label}</span>
                {i < f.results ? (
                  <m.span
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className={cn(i === checks.length - 1 ? "font-medium text-ink" : "text-ink-2")}
                  >
                    {check.result}
                  </m.span>
                ) : (
                  <span className="shimmer-text">Checking…</span>
                )}
              </m.li>
            ))}
          </ul>
        </div>
      ) : null}

      <AnimatePresence initial={false}>
        {f.agree ? (
          <m.p {...enter} className="flex items-start gap-1.5 text-xs leading-5 text-ok">
            <CheckIcon aria-hidden className="mt-1 size-3 shrink-0" strokeWidth={2.5} />
            Both sources say 14 days now. Nothing left to reconcile.
          </m.p>
        ) : null}
      </AnimatePresence>

      <AnimatePresence initial={false}>
        {f.verified ? (
          <m.div
            {...enter}
            className="rounded-md border border-ok/30 bg-paper-raised px-3.5 py-3 text-[13px]"
          >
            <p className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.08em] text-ok uppercase">
              <BadgeCheckIcon aria-hidden className="size-3" strokeWidth={2} />
              Verified answer
            </p>
            <p className="mt-2 text-ink-2">How long is the free trial?</p>
            <p className="mt-0.5 font-serif text-[1.375rem] leading-tight">14 days.</p>
            <dl className="mt-3 grid grid-cols-[4.75rem_minmax(0,1fr)] gap-x-2 gap-y-1 text-xs">
              <dt className="text-ink-3">Owner</dt>
              <dd>Dana Whitfield</dd>
              <dt className="text-ink-3">Re-check</dt>
              <dd>Wed, Dec 23</dd>
              <dt className="text-ink-3">Visible to</dt>
              <dd>Everyone who can open both sources</dd>
            </dl>
          </m.div>
        ) : null}
      </AnimatePresence>
    </div>
  )
}

function SourceCard({
  icon,
  name,
  value,
  struck = false,
  meta,
  tag,
}: {
  icon: ReactNode
  name: string
  value: string
  struck?: boolean
  meta: string
  tag: ReactNode
}) {
  return (
    <m.div {...enter} className="rounded-md border border-rule bg-paper-raised px-3.5 py-3">
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2 font-mono text-xs text-ink-2">
          {icon}
          <span className="truncate">{name}</span>
        </span>
        <AnimatePresence mode="wait" initial={false}>
          {tag ? (
            <m.span
              key={String(value) + String(struck)}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: 0.18 }}
            >
              {tag}
            </m.span>
          ) : null}
        </AnimatePresence>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <m.p
          key={value}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.22, ease }}
          className={cn(
            "mt-2 font-serif text-[1.5rem] leading-none tracking-[-0.01em] transition-colors duration-300",
            struck && "text-ink-3 line-through decoration-signal/70 decoration-1",
          )}
        >
          {value}
        </m.p>
      </AnimatePresence>
      <p className="mt-2 text-xs text-ink-3">{meta}</p>
    </m.div>
  )
}
