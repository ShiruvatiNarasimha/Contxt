"use client"

import {
  AlarmClockIcon,
  ArchiveIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  Clock3Icon,
  EllipsisVerticalIcon,
  FileTextIcon,
  ForwardIcon,
  InboxIcon,
  LockIcon,
  MailOpenIcon,
  MenuIcon,
  PencilIcon,
  ReplyIcon,
  SearchIcon,
  SendIcon,
  StarIcon,
  TagIcon,
  Trash2Icon,
} from "lucide-react"
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m } from "motion/react"
import { useRef, useState, type ReactNode } from "react"

import { cn } from "@/lib/utils"

import { BrandIcon } from "../../brand-icons"
import { people, type Person } from "../../demo-data"
import { LunoAvatar, PersonAvatar } from "../../primitives"
import { Playback } from "../chrome"
import { usePlayhead } from "../use-playhead"
import { MAIL_END, mail, mailAt } from "./surfaces-script"

const ease = [0.2, 0.7, 0.2, 1] as const
const enter = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.28, ease },
}

// Jordan works at Acme, so has no place in the Halcyon cast; an avatar is all we need.
const jordan: Person = { name: "Jordan Lee", initials: "JL", role: "Acme", tone: "rose" }

/**
 * The Acme thread in a mail client. Marcus cc’s Luno with an instruction; Luno
 * logs it, sets the reminder and replies to Marcus alone. The reminder can be undone.
 */
export function MailApp() {
  const root = useRef<HTMLDivElement>(null)
  const playhead = usePlayhead(root, MAIL_END)
  const f = mailAt(playhead.t)
  const [undone, setUndone] = useState(false)

  function replay() {
    setUndone(false)
    playhead.restart()
  }

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <div
          ref={root}
          className="overflow-hidden rounded-lg border border-rule-strong/70 bg-paper-raised text-ink shadow-[0_1px_2px_rgb(21_20_18/0.04),0_28px_72px_-36px_rgb(21_20_18/0.32)]"
        >
          <div className="flex h-12 items-center gap-3 border-b border-rule bg-paper px-3 sm:px-4">
            <span aria-hidden className="flex shrink-0 items-center gap-2.5 md:w-40">
              <MenuIcon className="size-4 text-ink-2" strokeWidth={1.75} />
              <BrandIcon slug="gmail" className="size-4" />
              <span className="hidden text-[15px] text-ink-2 sm:inline">Gmail</span>
            </span>
            <span
              aria-hidden
              className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md bg-paper-sunken px-3 text-xs text-ink-3 md:max-w-md"
            >
              <SearchIcon className="size-3.5 shrink-0" strokeWidth={2} />
              <span className="truncate">Search mail</span>
            </span>
            <span className="ml-auto flex shrink-0 items-center gap-1">
              <Playback playhead={playhead} name="the email thread" onReplay={replay} />
              <span aria-hidden className="hidden sm:inline-flex">
                <PersonAvatar person={people.marcus} size="sm" />
              </span>
            </span>
          </div>

          <div className="grid h-[33rem] md:grid-cols-[11rem_minmax(0,1fr)]">
            <Nav />
            <section aria-label={mail.subject} className="relative flex min-h-0 min-w-0 flex-col">
              <Toolbar />
              <div className="scrollbar-hidden min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-16 sm:px-6">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <h4 className="text-[1.25rem] leading-tight">{mail.subject}</h4>
                  <span className="flex gap-1.5">
                    <Label>Acme</Label>
                    <Label>Inbox</Label>
                  </span>
                </div>

                <div className="mt-4 divide-y divide-rule border-y border-rule">
                  <div className="flex items-center gap-3 py-3 text-[13px]">
                    <PersonAvatar person={jordan} />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-baseline justify-between gap-3">
                        <span className="font-semibold">{mail.earlier.from}</span>
                        <span className="shrink-0 text-xs text-ink-3">{mail.earlier.time}</span>
                      </p>
                      <p className="truncate text-ink-3">{mail.earlier.text}</p>
                    </div>
                  </div>

                  <AnimatePresence initial={false}>
                    {f.sent ? (
                      <m.article key="marcus" {...enter} className="py-4">
                        <Header
                          avatar={<PersonAvatar person={people.marcus} />}
                          name={people.marcus.name}
                          to="to Jordan, cc Luno"
                          time="10:36 (0 minutes ago)"
                        />
                        <p className="mt-3 text-sm leading-relaxed sm:pl-11">{mail.message}</p>
                        <p className="mt-3 text-xs text-ink-3 sm:pl-11">
                          Marcus Oyelaran · Account executive, Halcyon
                        </p>
                      </m.article>
                    ) : null}

                    {f.reading ? (
                      <m.p
                        key="reading"
                        {...enter}
                        exit={{ opacity: 0 }}
                        className="flex items-center gap-2 py-4 text-xs text-ink-3"
                      >
                        <span className="live-dot size-1.5 rounded-full bg-signal text-signal" />
                        <span className="shimmer-text">
                          Luno is reading the thread and the Acme deal
                        </span>
                      </m.p>
                    ) : null}

                    {f.replied ? (
                      <m.article key="luno" {...enter} className="py-4">
                        <Header
                          avatar={<LunoAvatar />}
                          name="Luno"
                          badge={
                            <span className="inline-flex items-center gap-1 rounded-full border border-rule-strong px-2 py-px font-mono text-[10px] tracking-[0.06em] text-ink-3 uppercase">
                              <LockIcon aria-hidden className="size-2.5" strokeWidth={2.5} />
                              Only you
                            </span>
                          }
                          to="to me"
                          time="10:36 (0 minutes ago)"
                        />
                        <p className="mt-3 text-sm leading-relaxed sm:pl-11">{mail.reply}</p>
                        {f.chips ? (
                          <m.ul {...enter} className="mt-3 flex flex-wrap gap-1.5 sm:pl-11">
                            <Chip icon={<FileTextIcon className="size-3" strokeWidth={2} />}>
                              {mail.note}
                            </Chip>
                            <Chip
                              icon={<AlarmClockIcon className="size-3" strokeWidth={2} />}
                              off={undone}
                            >
                              {undone ? "Reminder removed" : mail.reminder}
                            </Chip>
                          </m.ul>
                        ) : null}
                      </m.article>
                    ) : null}
                  </AnimatePresence>
                </div>

                <div aria-hidden className="mt-4 flex gap-2">
                  <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-rule-strong px-3.5 text-[13px] text-ink-2">
                    <ReplyIcon className="size-3.5" strokeWidth={2} />
                    Reply
                  </span>
                  <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-rule-strong px-3.5 text-[13px] text-ink-2">
                    <ForwardIcon className="size-3.5" strokeWidth={2} />
                    Forward
                  </span>
                </div>
              </div>

              <AnimatePresence initial={false}>
                {f.toast ? (
                  <m.div
                    key={undone ? "undone" : "set"}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 6 }}
                    transition={{ duration: 0.24, ease }}
                    role="status"
                    // A snackbar is dark on any theme; the scoped .dark flips its tokens.
                    className="dark absolute right-4 bottom-4 flex items-center gap-4 rounded-md bg-background py-2.5 pr-2 pl-4 text-[13px] text-foreground shadow-[0_12px_32px_-12px_rgb(21_20_18/0.5)] sm:right-6"
                  >
                    {undone ? (
                      <span className="pr-2">Reminder removed.</span>
                    ) : (
                      <>
                        <span>Reminder set for Fri, Sep&nbsp;25, 9:00</span>
                        <button
                          type="button"
                          onClick={() => setUndone(true)}
                          className="rounded-sm px-2 py-1 font-semibold text-signal transition-colors hover:bg-paper-raised"
                        >
                          Undo
                        </button>
                      </>
                    )}
                  </m.div>
                ) : null}
              </AnimatePresence>
            </section>
          </div>
        </div>
      </MotionConfig>
    </LazyMotion>
  )
}

function Nav() {
  const items = [
    { icon: InboxIcon, label: "Inbox", count: 12, active: true },
    { icon: StarIcon, label: "Starred" },
    { icon: Clock3Icon, label: "Snoozed" },
    { icon: SendIcon, label: "Sent" },
    { icon: FileTextIcon, label: "Drafts", count: 2 },
  ]
  return (
    <nav
      aria-hidden
      className="hidden flex-col gap-0.5 border-r border-rule bg-paper px-2 pt-3 md:flex"
    >
      <span className="mb-3 ml-1 inline-flex h-11 w-fit items-center gap-2.5 rounded-lg bg-paper-raised pr-5 pl-4 text-[13px] font-medium shadow-[0_1px_2px_rgb(21_20_18/0.08),0_1px_3px_rgb(21_20_18/0.06)]">
        <PencilIcon className="size-4" strokeWidth={1.75} />
        Compose
      </span>
      {items.map((item) => (
        <span
          key={item.label}
          className={cn(
            "flex h-8 items-center gap-3 rounded-md px-3 text-[13px]",
            item.active ? "bg-paper-sunken font-semibold text-ink" : "text-ink-2",
          )}
        >
          <item.icon className="size-3.5 shrink-0" strokeWidth={item.active ? 2.25 : 1.75} />
          <span className="flex-1">{item.label}</span>
          {item.count ? <span className="text-xs tabular-nums">{item.count}</span> : null}
        </span>
      ))}
      <p className="mt-4 px-3 pb-1 text-xs font-medium text-ink-3">Labels</p>
      {["Acme", "Renewal"].map((label) => (
        <span
          key={label}
          className="flex h-8 items-center gap-3 rounded-md px-3 text-[13px] text-ink-2"
        >
          <TagIcon className="size-3.5 shrink-0" strokeWidth={1.75} />
          {label}
        </span>
      ))}
    </nav>
  )
}

function Toolbar() {
  const actions = [ArchiveIcon, Trash2Icon, MailOpenIcon, Clock3Icon, EllipsisVerticalIcon]
  return (
    <div
      aria-hidden
      className="flex h-11 shrink-0 items-center justify-between border-b border-rule px-3 text-ink-2 sm:px-4"
    >
      <span className="flex items-center gap-1">
        <span className="inline-flex size-7 items-center justify-center">
          <ChevronLeftIcon className="size-4" strokeWidth={2} />
        </span>
        {actions.map((Icon, i) => (
          <span key={i} className="inline-flex size-7 items-center justify-center">
            <Icon className="size-3.5" strokeWidth={1.75} />
          </span>
        ))}
      </span>
      <span className="flex items-center gap-2 text-xs text-ink-3 tabular-nums">
        1 of 12
        <ChevronLeftIcon className="size-3.5 opacity-50" strokeWidth={2} />
        <ChevronRightIcon className="size-3.5" strokeWidth={2} />
      </span>
    </div>
  )
}

function Header({
  avatar,
  name,
  badge,
  to,
  time,
}: {
  avatar: ReactNode
  name: string
  badge?: ReactNode
  to: string
  time: string
}) {
  return (
    <div className="flex items-start gap-3">
      {avatar}
      <div className="min-w-0 flex-1 text-[13px] leading-5">
        <p className="flex flex-wrap items-center justify-between gap-x-3">
          <span className="flex items-center gap-2">
            <span className="font-semibold">{name}</span>
            {badge}
          </span>
          <span className="text-xs text-ink-3">{time}</span>
        </p>
        <p className="text-xs text-ink-3">{to}</p>
      </div>
    </div>
  )
}

function Label({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-[4px] bg-paper-sunken px-1.5 py-px text-[11px] text-ink-2">
      {children}
    </span>
  )
}

function Chip({
  icon,
  off = false,
  children,
}: {
  icon: ReactNode
  off?: boolean
  children: ReactNode
}) {
  return (
    <li
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-rule bg-paper-raised px-2.5 py-0.5 text-xs transition-colors duration-200",
        off ? "text-ink-3 line-through decoration-1" : "text-ink-2",
      )}
    >
      <span className={cn(off ? "text-ink-3" : "text-ok")}>{icon}</span>
      {children}
    </li>
  )
}
