"use client"

import {
  AtSignIcon,
  BellIcon,
  BoldIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CodeIcon,
  HouseIcon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  ListOrderedIcon,
  LockIcon,
  MessagesSquareIcon,
  PaperclipIcon,
  PlusIcon,
  SearchIcon,
  SendHorizontalIcon,
  SquarePenIcon,
  StrikethroughIcon,
  TypeIcon,
} from "lucide-react"
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m } from "motion/react"
import { useEffect, useRef, useState, type ReactNode } from "react"

import { cn } from "@/lib/utils"

import { people, type Person } from "../../demo-data"
import { Answer } from "../../live-demo/conversation"
import { ToolIcon } from "../../live-demo/tool-icon"
import { Mention, MessageMeta, LunoAvatar, PersonAvatar } from "../../primitives"
import { Playback } from "../chrome"
import { useFollow } from "../use-follow"
import { usePlayhead } from "../use-playhead"
import { SLACK_END, slack, slackAt } from "./surfaces-script"

const ease = [0.2, 0.7, 0.2, 1] as const
const enter = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.28, ease },
}

type ActionState = "idle" | "working" | "done" | "dismissed"

/**
 * #deal-acme, the way it looks in Slack: workspace rail, sidebar, channel, composer.
 * Marcus types, Luno reads three sources and answers in the channel — from what all
 * three members can open — and the reader can take the action it offers.
 */
export function SlackApp() {
  const root = useRef<HTMLDivElement>(null)
  const pane = useRef<HTMLDivElement>(null)
  const timer = useRef<number | undefined>(undefined)
  const playhead = usePlayhead(root, SLACK_END)
  const f = slackAt(playhead.t)
  const [action, setAction] = useState<ActionState>("idle")
  const follow = useFollow(pane, `${playhead.t}-${action}`)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  function add() {
    setAction("working")
    timer.current = window.setTimeout(() => setAction("done"), 800)
  }

  function replay() {
    window.clearTimeout(timer.current)
    setAction("idle")
    follow.reset()
    playhead.restart()
  }

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <div
          ref={root}
          className="overflow-hidden rounded-lg border border-rule-strong/70 bg-paper-raised text-ink shadow-[0_1px_2px_rgb(21_20_18/0.04),0_28px_72px_-36px_rgb(21_20_18/0.32)]"
        >
          {/* Slack’s frame is dark around a light channel; the scoped .dark flips the tokens. */}
          <div className="dark flex h-10 items-center gap-3 bg-paper-sunken px-3 text-foreground">
            <span aria-hidden className="hidden items-center gap-1 text-ink-3 md:flex md:w-40">
              <ChevronLeftIcon className="size-4" strokeWidth={2} />
              <ChevronRightIcon className="size-4 opacity-50" strokeWidth={2} />
            </span>
            <span
              aria-hidden
              className="flex h-6 min-w-0 flex-1 items-center justify-center gap-2 rounded-md border border-rule-strong bg-paper-raised px-2.5 text-xs text-ink-3 md:mx-auto md:max-w-96"
            >
              <SearchIcon className="size-3 shrink-0" strokeWidth={2} />
              <span className="truncate">Search Halcyon</span>
            </span>
            <span className="flex shrink-0 items-center gap-1 md:w-40 md:justify-end">
              <Playback playhead={playhead} name="the Slack conversation" onReplay={replay} />
              <span aria-hidden className="relative hidden sm:inline-flex">
                <PersonAvatar person={slack.asker} size="sm" />
                <span className="absolute -right-0.5 -bottom-0.5 size-2 rounded-full bg-ok ring-2 ring-paper-sunken" />
              </span>
            </span>
          </div>

          <div className="grid h-[33rem] md:grid-cols-[3.25rem_12.5rem_minmax(0,1fr)]">
            <Rail />
            <Sidebar />
            <section aria-label="#deal-acme" className="flex min-h-0 min-w-0 flex-col">
              <ChannelHeader />
              <div
                ref={pane}
                onScroll={follow.onScroll}
                className="scrollbar-hidden min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-3 pb-4 sm:px-5"
              >
                <ol className="space-y-4">
                  <DayDivider>Yesterday</DayDivider>
                  <Message author={slack.history.author} time={slack.history.time}>
                    {slack.history.text}
                  </Message>
                  <DayDivider>Today</DayDivider>
                  <AnimatePresence initial={false}>
                    {f.sent ? (
                      <Message key="question" author={slack.asker} time="9:12" animate>
                        <Mention>@Luno</Mention> {slack.question}
                      </Message>
                    ) : null}
                    {f.working ? (
                      <m.li key="working" {...enter} exit={{ opacity: 0 }} className="flex gap-3">
                        <LunoAvatar />
                        <div className="min-w-0">
                          <MessageMeta name="Luno" time="9:12" app />
                          <p className="mt-0.5 text-sm">
                            <span className="shimmer-text">{slack.status}</span>
                          </p>
                        </div>
                      </m.li>
                    ) : null}
                    {f.answerChars > 0 ? (
                      <m.li key="answer" {...enter} className="flex gap-3">
                        <LunoAvatar />
                        <div className="min-w-0 flex-1">
                          <MessageMeta name="Luno" time="9:12" app />
                          <Answer
                            blocks={slack.answer}
                            chars={f.answerChars}
                            streaming={f.streaming}
                            sources={slack.sources}
                            idPrefix="slack"
                          />
                          {f.sources ? <Attachment /> : null}
                          {f.actions ? (
                            <Actions
                              state={action}
                              onAdd={add}
                              onDismiss={() => setAction("dismissed")}
                            />
                          ) : null}
                        </div>
                      </m.li>
                    ) : null}
                  </AnimatePresence>
                </ol>
              </div>
              <Composer typed={f.typed} />
            </section>
          </div>
        </div>
      </MotionConfig>
    </LazyMotion>
  )
}

function Rail() {
  const items = [
    { icon: HouseIcon, label: "Home", active: true },
    { icon: MessagesSquareIcon, label: "DMs" },
    { icon: BellIcon, label: "Activity" },
  ]
  return (
    <div
      aria-hidden
      className="dark hidden flex-col items-center gap-3 bg-paper-sunken pt-3 pb-4 text-foreground md:flex"
    >
      <span className="inline-flex size-8 items-center justify-center rounded-lg bg-ink font-serif text-[15px] text-paper">
        H
      </span>
      {items.map((item) => (
        <span key={item.label} className="flex flex-col items-center gap-0.5">
          <span
            className={cn(
              "inline-flex size-8 items-center justify-center rounded-lg",
              item.active ? "bg-paper-raised text-ink" : "text-ink-3",
            )}
          >
            <item.icon className="size-4" strokeWidth={1.75} />
          </span>
          <span className="text-[9px] text-ink-3">{item.label}</span>
        </span>
      ))}
      <span className="mt-auto inline-flex size-7 items-center justify-center rounded-full bg-paper-raised text-ink-3">
        <PlusIcon className="size-3.5" strokeWidth={2} />
      </span>
    </div>
  )
}

function Sidebar() {
  const channels = [
    { name: "general" },
    { name: "deal-acme", active: true },
    { name: "launch-atlas", unread: 2 },
    { name: "support" },
  ]
  const dms: { person: Person; online: boolean }[] = [
    { person: people.priya, online: true },
    { person: people.dana, online: true },
    { person: people.sofia, online: false },
  ]
  return (
    <div
      aria-hidden
      className="dark hidden min-h-0 flex-col overflow-hidden border-r border-rule bg-background pt-3 text-[13px] text-ink-2 md:flex"
    >
      <p className="flex items-center justify-between px-3 pb-3">
        <span className="flex items-center gap-1 text-[15px] font-semibold text-ink">
          Halcyon
          <ChevronDownIcon className="size-3.5 text-ink-3" strokeWidth={2} />
        </span>
        <span className="inline-flex size-7 items-center justify-center rounded-md bg-paper-raised text-ink-2">
          <SquarePenIcon className="size-3.5" strokeWidth={2} />
        </span>
      </p>
      <div className="space-y-0.5 px-2">
        <SideItem icon={<MessagesSquareIcon className="size-3.5" strokeWidth={1.75} />}>
          Threads
        </SideItem>
        <SideItem icon={<SendHorizontalIcon className="size-3.5" strokeWidth={1.75} />}>
          Drafts &amp; sent
        </SideItem>
      </div>
      <SideGroup label="Channels">
        {channels.map((c) => (
          <SideItem
            key={c.name}
            active={c.active}
            strong={Boolean(c.unread)}
            icon={<span className="w-3.5 text-center text-ink-3">#</span>}
            badge={c.unread}
          >
            {c.name}
          </SideItem>
        ))}
      </SideGroup>
      <SideGroup label="Direct messages">
        {dms.map(({ person, online }) => (
          <SideItem
            key={person.name}
            icon={
              <span className="relative inline-flex">
                <PersonAvatar person={person} size="sm" />
                <span
                  className={cn(
                    "absolute -right-0.5 -bottom-0.5 size-2 rounded-full ring-2 ring-background",
                    online ? "bg-ok" : "border border-ink-3 bg-background",
                  )}
                />
              </span>
            }
          >
            {person.name}
          </SideItem>
        ))}
      </SideGroup>
      <SideGroup label="Apps">
        <SideItem icon={<LunoAvatar size="sm" />}>Luno</SideItem>
      </SideGroup>
    </div>
  )
}

function SideGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-4 px-2">
      <p className="flex items-center gap-1 px-2 pb-1 text-xs text-ink-3">
        <ChevronDownIcon className="size-3" strokeWidth={2} />
        {label}
      </p>
      <div className="space-y-0.5">{children}</div>
    </div>
  )
}

function SideItem({
  icon,
  active = false,
  strong = false,
  badge,
  children,
}: {
  icon: ReactNode
  active?: boolean
  strong?: boolean
  badge?: number
  children: ReactNode
}) {
  return (
    <p
      className={cn(
        "flex h-7 items-center gap-2 rounded-md px-2",
        active && "bg-ink text-paper",
        strong && !active && "font-semibold text-ink",
      )}
    >
      <span className="inline-flex w-5 shrink-0 justify-center">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {badge ? (
        <span className="rounded-full bg-signal px-1.5 font-mono text-[10px] leading-4 text-paper-raised tabular-nums">
          {badge}
        </span>
      ) : null}
    </p>
  )
}

function ChannelHeader() {
  return (
    <div aria-hidden className="shrink-0 border-b border-rule">
      <div className="flex h-12 items-center justify-between gap-3 px-4 sm:px-5">
        <span className="flex min-w-0 items-center gap-1 text-[15px] font-semibold">
          <span className="font-normal text-ink-3">#</span>
          <span className="truncate">{slack.channel}</span>
          <ChevronDownIcon className="size-3.5 shrink-0 text-ink-3" strokeWidth={2} />
        </span>
        <span className="flex shrink-0 items-center gap-2 rounded-md border border-rule px-1.5 py-0.5">
          <span className="flex gap-0.5">
            {slack.members.map((member) => (
              <PersonAvatar key={member.name} person={member} size="sm" />
            ))}
          </span>
          <span className="text-xs text-ink-2 tabular-nums">{slack.members.length}</span>
        </span>
      </div>
      <div className="flex h-8 items-end gap-5 px-4 text-[13px] sm:px-5">
        <span className="border-b-2 border-ink pb-1.5 font-medium">Messages</span>
        <span className="pb-2 text-ink-3">Canvas</span>
        <span className="pb-2 text-ink-3">Files</span>
        <span className="hidden truncate pb-2 text-xs text-ink-3 sm:inline">· {slack.topic}</span>
      </div>
    </div>
  )
}

function DayDivider({ children }: { children: ReactNode }) {
  return (
    <li aria-hidden className="relative flex justify-center py-1">
      <span className="absolute inset-x-0 top-1/2 h-px bg-rule" />
      <span className="relative rounded-full border border-rule bg-paper-raised px-3 py-0.5 text-[11px] font-medium text-ink-2">
        {children}
      </span>
    </li>
  )
}

function Message({
  author,
  time,
  animate = false,
  children,
}: {
  author: Person
  time: string
  animate?: boolean
  children: ReactNode
}) {
  const body = (
    <>
      <PersonAvatar person={author} />
      <div className="min-w-0">
        <MessageMeta name={author.name} time={time} />
        <p className="mt-0.5 text-sm leading-relaxed">{children}</p>
      </div>
    </>
  )
  return animate ? (
    <m.li {...enter} className="flex gap-3">
      {body}
    </m.li>
  ) : (
    <li className="flex gap-3">{body}</li>
  )
}

/** The sources, as a Slack attachment: a rule down the left, one line each. */
function Attachment() {
  return (
    <m.div {...enter} className="mt-2.5 border-l-[3px] border-rule-strong pl-3">
      <p className="text-xs font-semibold text-ink-2">Sources</p>
      <ol className="mt-1 space-y-0.5">
        {slack.sources.map((source, i) => (
          <li
            key={source.title}
            id={`slack-src-${i + 1}`}
            className="flex min-w-0 scroll-mt-32 items-center gap-2 text-xs leading-5 text-ink-2"
          >
            <span className="w-2 font-mono text-signal tabular-nums">{i + 1}</span>
            <ToolIcon tool={source.icon} className="size-3" />
            <span className="truncate">{source.title}</span>
            <span className="hidden shrink-0 text-ink-3 sm:inline">· {source.meta}</span>
          </li>
        ))}
      </ol>
    </m.div>
  )
}

function Actions({
  state,
  onAdd,
  onDismiss,
}: {
  state: ActionState
  onAdd: () => void
  onDismiss: () => void
}) {
  return (
    <m.div {...enter} className="mt-3">
      <AnimatePresence mode="wait" initial={false}>
        {state === "done" || state === "dismissed" ? (
          <m.p
            key="settled"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            className={cn(
              "flex items-center gap-1.5 text-xs",
              state === "done" ? "text-ok" : "text-ink-3",
            )}
          >
            {state === "done" ? (
              <>
                <CheckIcon aria-hidden className="size-3.5" strokeWidth={2.5} />
                Marcus added this to Acme — FY27 renewal · 9:13
              </>
            ) : (
              "Dismissed. Nothing was added."
            )}
          </m.p>
        ) : (
          <m.div key="buttons" exit={{ opacity: 0, y: -4 }} className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onAdd}
              disabled={state === "working"}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-ok px-3 text-[13px] font-semibold text-paper-raised transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.97] disabled:opacity-70"
            >
              {state === "working" ? (
                <>
                  <span
                    aria-hidden
                    className="size-3 animate-spin rounded-full border-[1.5px] border-paper-raised/40 border-t-paper-raised"
                  />
                  Adding…
                </>
              ) : (
                "Add to the deal"
              )}
            </button>
            <button
              type="button"
              onClick={onDismiss}
              disabled={state === "working"}
              className="inline-flex h-8 items-center rounded-md border border-rule-strong px-3 text-[13px] font-semibold text-ink-2 transition-colors hover:bg-paper-sunken hover:text-ink"
            >
              Not now
            </button>
          </m.div>
        )}
      </AnimatePresence>
      <p className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-3">
        <LockIcon aria-hidden className="size-3" strokeWidth={2} />
        Only sources all 3 members of #{slack.channel} can open
      </p>
    </m.div>
  )
}

function Composer({ typed }: { typed: number }) {
  const text = slack.question.slice(0, typed)
  const format = [
    BoldIcon,
    ItalicIcon,
    StrikethroughIcon,
    LinkIcon,
    ListIcon,
    ListOrderedIcon,
    CodeIcon,
  ]
  return (
    <div aria-hidden className="shrink-0 px-4 pb-4 sm:px-5">
      <div className="rounded-lg border border-rule-strong bg-paper-raised">
        <div className="flex items-center gap-0.5 border-b border-rule px-2 py-1 text-ink-3">
          {format.map((Icon, i) => (
            <span key={i} className="inline-flex size-6 items-center justify-center">
              <Icon className="size-3.5" strokeWidth={2} />
            </span>
          ))}
        </div>
        <p className="min-h-9 px-3 py-2 text-sm leading-5">
          {typed > 0 ? (
            <>
              <Mention>@Luno</Mention> {text}
              <span className="ml-px inline-block h-[1.1em] w-px translate-y-[0.2em] animate-pulse bg-ink" />
            </>
          ) : (
            <span className="text-ink-3">Message #{slack.channel}</span>
          )}
        </p>
        <div className="flex items-center justify-between px-2 pb-1.5 text-ink-3">
          <span className="flex items-center gap-0.5">
            {[PlusIcon, TypeIcon, AtSignIcon, PaperclipIcon].map((Icon, i) => (
              <span key={i} className="inline-flex size-6 items-center justify-center">
                <Icon className="size-3.5" strokeWidth={2} />
              </span>
            ))}
          </span>
          <span
            className={cn(
              "inline-flex size-7 items-center justify-center rounded-md transition-colors duration-200",
              typed > 0 ? "bg-ok text-paper-raised" : "text-ink-3",
            )}
          >
            <SendHorizontalIcon className="size-3.5" strokeWidth={2} />
          </span>
        </div>
      </div>
    </div>
  )
}
