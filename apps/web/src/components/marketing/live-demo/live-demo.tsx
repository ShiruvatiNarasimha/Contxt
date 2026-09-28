"use client"

import { ChevronsUpDownIcon, SearchIcon } from "lucide-react"
import { LazyMotion, domAnimation, useInView } from "motion/react"
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type UIEvent } from "react"

import { cn } from "@/lib/utils"

import { LunoAvatar, PersonAvatar } from "../primitives"
import { ChannelHeader, Composer, Messages, type Approval } from "./conversation"
import { Inspector } from "./inspector"
import { scenarios } from "./scenarios"
import { frameAt, schedule } from "./timeline"
import { ToolStack } from "./tool-icon"
import { useDemoClock, usePrefersReducedMotion } from "./use-demo-clock"

const connected = ["slack", "github", "linear", "notion", "gmail", "googledrive"] as const

export function LiveDemo() {
  const [index, setIndex] = useState(0)
  const [time, setTime] = useState(0)
  const [approval, setApproval] = useState<Approval>("idle")
  const [stepsOpen, setStepsOpen] = useState(false)
  const [panel, setPanel] = useState<"chat" | "inside">("chat")

  const root = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const approveTimer = useRef<number | undefined>(undefined)

  const inView = useInView(root, { amount: 0.3 })
  const reduced = usePrefersReducedMotion()

  const scenario = scenarios[index]
  const sch = schedule(scenario)
  const frame = frameAt(scenario, sch, reduced ? Number.POSITIVE_INFINITY : time)

  useDemoClock(inView && !reduced && time < sch.end, setTime)

  // Follow the conversation as it grows, unless the reader scrolled up to look at something.
  useLayoutEffect(() => {
    const el = scroller.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  })

  useEffect(() => () => window.clearTimeout(approveTimer.current), [])

  function play(i: number) {
    window.clearTimeout(approveTimer.current)
    stick.current = true
    setIndex(i)
    setTime(0)
    setApproval("idle")
    setStepsOpen(false)
  }

  function approve() {
    setApproval("working")
    approveTimer.current = window.setTimeout(() => setApproval("done"), 900)
  }

  function onScroll(event: UIEvent<HTMLDivElement>) {
    const el = event.currentTarget
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48
  }

  const workedSeconds = ((sch.thinkEnd - sch.thinkStart) / 1000).toFixed(1)
  const insideLive = frame.stages.some((s) => s === "active")

  return (
    <LazyMotion features={domAnimation} strict>
      <div ref={root}>
        {/* Below lg the two panes share the window; a switch picks one. */}
        <div
          role="group"
          aria-label="Demo view"
          className="mb-3 inline-flex rounded-lg border border-rule bg-paper-raised p-1 lg:hidden"
        >
          {(
            [
              ["chat", "Conversation"],
              ["inside", "Inside Luno"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={panel === value}
              onClick={() => setPanel(value)}
              className={cn(
                "inline-flex h-8 items-center gap-2 rounded-md px-3 text-[13px] transition-colors",
                panel === value ? "bg-ink text-paper" : "text-ink-2 hover:text-ink",
              )}
            >
              {label}
              {value === "inside" && insideLive && panel !== "inside" ? (
                <span className="live-dot size-1.5 rounded-full bg-signal" />
              ) : null}
            </button>
          ))}
        </div>

        <div className="overflow-hidden rounded-lg border border-rule-strong/70 bg-paper-raised shadow-[0_1px_2px_rgb(21_20_18/0.04),0_32px_80px_-32px_rgb(21_20_18/0.35)]">
          <TopBar />
          <div className="grid h-[640px] grid-cols-1 lg:h-[680px] lg:grid-cols-[13rem_minmax(0,1fr)_21rem]">
            <Sidebar active={index} onPick={play} />

            <section
              aria-label="Conversation"
              className={cn(
                "min-h-0 min-w-0 flex-col",
                panel === "chat" ? "flex" : "hidden lg:flex",
              )}
            >
              <ChannelHeader scenario={scenario} onReplay={() => play(index)} />
              <Messages
                scenario={scenario}
                frame={frame}
                approval={approval}
                stepsOpen={stepsOpen}
                workedSeconds={workedSeconds}
                onToggleSteps={() => setStepsOpen((open) => !open)}
                onApprove={approve}
                onDismiss={() => setApproval("dismissed")}
                scrollRef={scroller}
                onScroll={onScroll}
              />
              <div className="shrink-0 border-t border-rule px-4 pt-3 pb-4 sm:px-5">
                <Suggestions active={index} onPick={play} />
                <div className="mt-2.5">
                  <Composer
                    scenario={scenario}
                    text={frame.composer}
                    typing={!frame.sent && frame.composer.length > 0}
                  />
                </div>
              </div>
            </section>

            <aside
              aria-label="Inside Luno"
              className={cn(
                "min-h-0 border-rule lg:block lg:border-l",
                panel === "inside" ? "block" : "hidden",
              )}
            >
              <Inspector scenario={scenario} frame={frame} approval={approval} />
            </aside>
          </div>
        </div>
      </div>
    </LazyMotion>
  )
}

function TopBar() {
  return (
    <div
      aria-hidden
      className="flex h-11 items-center justify-between gap-4 border-b border-rule bg-paper px-3 sm:px-4"
    >
      <span className="flex items-center gap-2 text-[13px] font-semibold">
        <span className="inline-flex size-5 items-center justify-center rounded-[5px] bg-ink font-serif text-[12px] font-normal text-paper">
          H
        </span>
        Halcyon
        <ChevronsUpDownIcon className="size-3 text-ink-3" strokeWidth={2} />
      </span>
      <span className="hidden h-7 w-72 items-center gap-2 rounded-md border border-rule bg-paper-raised px-2.5 text-xs text-ink-3 md:flex">
        <SearchIcon className="size-3.5" strokeWidth={2} />
        Search Halcyon
        <kbd className="ml-auto font-mono text-[10px]">⌘K</kbd>
      </span>
      <span className="flex items-center gap-2 font-mono text-[11px] text-ink-3">
        <ToolStack tools={[...connected]} />
        <span className="hidden sm:inline">+3 connected</span>
      </span>
    </div>
  )
}

function Sidebar({ active, onPick }: { active: number; onPick: (i: number) => void }) {
  const channels = scenarios.map((s, i) => ({ s, i })).filter(({ s }) => !s.channel.dm)
  const dms = scenarios.map((s, i) => ({ s, i })).filter(({ s }) => s.channel.dm)
  const asker = scenarios[active].asker

  return (
    <nav
      aria-label="Demo channels"
      className="hidden min-h-0 flex-col justify-between border-r border-rule bg-paper lg:flex"
    >
      <div className="space-y-5 px-2.5 py-4">
        <SidebarGroup label="Channels">
          {channels.map(({ s, i }) => (
            <SidebarItem key={s.id} active={active === i} onClick={() => onPick(i)}>
              <span className="w-3 text-ink-3">#</span>
              {s.channel.name}
            </SidebarItem>
          ))}
        </SidebarGroup>
        <SidebarGroup label="Direct messages">
          {dms.map(({ s, i }) => (
            <SidebarItem key={s.id} active={active === i} onClick={() => onPick(i)}>
              <LunoAvatar size="sm" />
              Luno
            </SidebarItem>
          ))}
        </SidebarGroup>
      </div>
      <div className="border-t border-rule px-4 py-3">
        <p className="font-mono text-[10px] tracking-[0.06em] text-ink-3 uppercase">Signed in as</p>
        <p className="mt-2 flex items-center gap-2 text-[13px]">
          <PersonAvatar person={asker} size="sm" />
          <span className="min-w-0">
            <span className="block truncate">{asker.name}</span>
            <span className="block truncate text-[11px] text-ink-3">{asker.role}</span>
          </span>
        </p>
      </div>
    </nav>
  )
}

function SidebarGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="px-2 font-mono text-[10px] tracking-[0.06em] text-ink-3 uppercase">{label}</p>
      <ul className="mt-1.5 space-y-0.5">{children}</ul>
    </div>
  )
}

function SidebarItem({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-current={active ? "true" : undefined}
        className={cn(
          "flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] transition-colors",
          active ? "bg-paper-sunken font-medium text-ink" : "text-ink-2 hover:bg-paper-sunken/60",
        )}
      >
        {children}
      </button>
    </li>
  )
}

function Suggestions({ active, onPick }: { active: number; onPick: (i: number) => void }) {
  return (
    <div className="-mx-4 scrollbar-hidden flex items-center gap-1.5 overflow-x-auto [mask-image:linear-gradient(to_right,black_85%,transparent)] px-4 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:[mask-image:none] sm:px-0">
      <span className="shrink-0 font-mono text-[11px] text-ink-3">Ask</span>
      {scenarios.map((s, i) => (
        <button
          key={s.id}
          type="button"
          onClick={() => onPick(i)}
          aria-pressed={active === i}
          className={cn(
            "h-7 shrink-0 rounded-full border px-2.5 text-xs whitespace-nowrap transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.97]",
            active === i
              ? "border-ink bg-ink text-paper"
              : "border-rule-strong bg-paper-raised text-ink-2 hover:border-ink-3 hover:text-ink",
          )}
        >
          {s.prompt}
        </button>
      ))}
    </div>
  )
}
