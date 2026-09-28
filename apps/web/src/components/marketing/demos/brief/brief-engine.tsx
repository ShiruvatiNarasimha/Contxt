"use client"

import { LockIcon, MoonIcon } from "lucide-react"
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m } from "motion/react"
import { useRef, useState, type ReactNode } from "react"

import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { cn } from "@/lib/utils"

import { people } from "../../demo-data"
import { ToolIcon } from "../../live-demo/tool-icon"
import { FigCaption, MockButton, LunoAvatar } from "../../primitives"
import { DemoWindow, PaneLabel, WindowTitle } from "../chrome"
import { progress, usePlayhead } from "../use-playhead"
import { BAR, candidates, selectBrief, type Brief, type Candidate } from "./brief-script"

const ease = [0.2, 0.7, 0.2, 1] as const
const LIMITS = ["1", "2", "3", "4", "5"]

/**
 * Priya’s settings, and what they do to her Thursday. Renders two cells of the
 * section’s 12-column grid: the controls under the prose, the figure beside them.
 */
export function BriefEngine() {
  const root = useRef<HTMLDivElement>(null)
  const [limit, setLimit] = useState(3)
  const [quietHours, setQuietHours] = useState(true)
  const brief = selectBrief(candidates, { limit, quietHours })
  // Score bars fill once, the first time the figure is on screen.
  const playhead = usePlayhead(root, 1200)
  const fill = progress(playhead.t, 150, 1100)

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <div className="col-span-12 lg:col-span-3">
          <div className="lg:sticky lg:top-28">
            <p className="font-mono text-xs tracking-[0.08em] text-ink-3 uppercase">
              Priya’s settings
            </p>
            <dl className="mt-4 grid border-t border-rule sm:grid-cols-3 lg:grid-cols-1">
              <div className="border-b border-rule py-3.5 sm:border-r sm:pr-4 lg:border-r-0 lg:pr-0">
                <dt className="flex items-center justify-between gap-3">
                  <label
                    htmlFor="brief-quiet-hours"
                    className="font-mono text-xs leading-6 tracking-[0.06em] text-ink-3 uppercase"
                  >
                    Quiet hours
                  </label>
                  <Switch
                    id="brief-quiet-hours"
                    checked={quietHours}
                    onCheckedChange={setQuietHours}
                  />
                </dt>
                <dd
                  className={cn(
                    "mt-1 text-[15px] text-ink-2",
                    !quietHours && "text-ink-3 line-through decoration-1",
                  )}
                >
                  7 pm to 8 am, and weekends
                </dd>
              </div>
              <div className="border-b border-rule py-3.5 sm:border-r sm:px-4 lg:border-r-0 lg:px-0">
                <dt
                  id="brief-limit"
                  className="font-mono text-xs leading-6 tracking-[0.06em] text-ink-3 uppercase"
                >
                  Daily limit
                </dt>
                <dd className="mt-2">
                  <ToggleGroup
                    type="single"
                    aria-labelledby="brief-limit"
                    value={String(limit)}
                    onValueChange={(value) => value && setLimit(Number(value))}
                    spacing={0.5}
                    className="rounded-md border border-rule-strong bg-paper-raised p-0.5"
                  >
                    {LIMITS.map((value) => (
                      <ToggleGroupItem
                        key={value}
                        value={value}
                        aria-label={`${value} a day`}
                        className="h-8 min-w-8 rounded-[5px] px-2 font-mono text-[13px] text-ink-2 tabular-nums hover:bg-paper-sunken hover:text-ink data-[state=on]:bg-ink data-[state=on]:text-paper data-[state=on]:hover:bg-ink data-[state=on]:hover:text-paper"
                      >
                        {value}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </dd>
              </div>
              <div className="border-b border-rule py-3.5 sm:pl-4 lg:pl-0">
                <dt className="flex items-center justify-between gap-3 font-mono text-xs leading-6 tracking-[0.06em] text-ink-3 uppercase">
                  Never contacts
                  <LockIcon
                    aria-label="The same for everyone"
                    className="size-3.5 shrink-0"
                    strokeWidth={2}
                  />
                </dt>
                <dd className="mt-1 text-[15px] text-ink-2">
                  Customers, or anyone outside the company
                </dd>
              </div>
            </dl>
            <p className="mt-4 text-sm leading-relaxed text-ink-3">
              Change them and watch Fig.&nbsp;4. The ranking stays the same; what reaches Priya
              doesn’t.
            </p>
          </div>
        </div>

        <figure ref={root} className="col-span-12 lg:col-span-9">
          <DemoWindow
            bar={
              <>
                <WindowTitle>Thu, Sep&nbsp;24 · Priya Raman</WindowTitle>
                <span className="shrink-0 font-mono text-[11px] text-ink-3 tabular-nums">
                  Sent {brief.sent} of {candidates.length}
                </span>
              </>
            }
          >
            <div className="grid md:grid-cols-2">
              <Inbox brief={brief} limit={limit} />
              <Ranked brief={brief} fill={fill} />
            </div>
          </DemoWindow>
          <FigCaption figure="4">
            Everything Luno could have told Priya on Thursday, ranked by how much it matters to her.
            Only what clears the bar and fits her limit reaches her.
          </FigCaption>
        </figure>
      </MotionConfig>
    </LazyMotion>
  )
}

function Ranked({ brief, fill }: { brief: Brief; fill: number }) {
  const ranked = [...candidates].sort((a, b) => b.score - a.score)
  const reasons = new Map(brief.held.map((h) => [h.candidate.id, h.reason]))

  return (
    <section
      aria-label="Everything Luno could have sent, ranked"
      className="min-w-0 border-t border-rule bg-paper md:order-first md:border-t-0 md:border-r"
    >
      <div className="flex h-11 items-center justify-between gap-3 border-b border-rule px-4">
        <PaneLabel>Could have sent · ranked</PaneLabel>
        <span className="font-mono text-[10px] text-ink-3">bar {BAR.toFixed(2)}</span>
      </div>
      <ol className="divide-y divide-rule">
        {ranked.map((c) => {
          const outcome = brief.outcome[c.id]
          const sent = outcome !== "held"
          return (
            <li key={c.id} className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-3 px-4 py-2.5">
              <span className="pt-0.5">
                <span className="block font-mono text-[11px] leading-4 text-ink-2 tabular-nums">
                  {(c.score * fill).toFixed(2)}
                </span>
                <span className="mt-1 block h-1 overflow-hidden rounded-full bg-rule">
                  <span
                    className={cn(
                      "block h-full rounded-full transition-[width,background-color] duration-300 ease-out",
                      c.score >= BAR ? "bg-ink" : "bg-ink-3",
                    )}
                    style={{ width: `${Math.round(c.score * fill * 100)}%` }}
                  />
                </span>
              </span>
              <span className="min-w-0">
                <span
                  className={cn(
                    "flex min-w-0 items-center gap-1.5 text-[13px] leading-5 transition-colors duration-200",
                    sent ? "text-ink" : "text-ink-3",
                  )}
                >
                  <ToolIcon tool={c.tool} className={cn("size-3", !sent && "opacity-60")} />
                  <span className="truncate">{c.label}</span>
                </span>
                <AnimatePresence mode="wait" initial={false}>
                  <m.span
                    key={`${outcome}-${reasons.get(c.id) ?? ""}`}
                    initial={{ opacity: 0, y: 3 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -3 }}
                    transition={{ duration: 0.18, ease }}
                    className={cn(
                      "mt-0.5 block text-[11px] leading-4",
                      outcome === "held" ? "text-ink-3" : "text-ok",
                    )}
                  >
                    {outcome === "brief"
                      ? `${c.kind} · in the 8:30 brief`
                      : outcome === "ping"
                        ? `${c.kind} · sent at ${c.overnight?.at.split(" ")[1]}`
                        : reasons.get(c.id)}
                  </m.span>
                </AnimatePresence>
              </span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function Inbox({ brief, limit }: { brief: Brief; limit: number }) {
  return (
    <section aria-label="What Priya gets" className="flex min-w-0 flex-col">
      <div className="flex h-11 items-center gap-2 border-b border-rule px-4">
        <LunoAvatar size="sm" />
        <span className="text-[13px] font-semibold">Luno</span>
        <span className="truncate text-xs text-ink-3">· Direct message to {people.priya.name}</span>
      </div>
      <div className="flex-1 px-4 py-4">
        <AnimatePresence initial={false}>
          {brief.pings.map((c) => (
            <Grow key={c.id} as="div">
              <div className="mb-4 rounded-md border border-rule bg-paper px-3 py-2.5">
                <p className="flex items-center gap-1.5 font-mono text-[11px] text-ink-3">
                  <MoonIcon aria-hidden className="size-3" strokeWidth={2} />
                  {c.overnight?.at} · quiet hours off
                </p>
                <p className="mt-1 text-[13px] leading-relaxed">{c.text}</p>
                <p className="mt-1 text-xs text-ink-3">
                  {c.overnight?.resolved}. It could have waited.
                </p>
              </div>
            </Grow>
          ))}
        </AnimatePresence>

        <p className="flex items-baseline justify-between gap-3">
          <span className="text-[13px] font-semibold">Thursday brief</span>
          <span className="font-mono text-[11px] text-ink-3">Sep&nbsp;24 · 8:30</span>
        </p>
        <ol className="mt-2">
          <AnimatePresence initial={false}>
            {brief.brief.map((c: Candidate, i) => (
              <Grow key={c.id}>
                <div className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-1 border-t border-rule py-3">
                  <span className="font-mono text-xs leading-5 text-signal tabular-nums">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13px] leading-relaxed">{c.text}</p>
                    <div className="mt-2">
                      <MockButton variant="outline">{c.action}</MockButton>
                    </div>
                  </div>
                </div>
              </Grow>
            ))}
          </AnimatePresence>
        </ol>
        <AnimatePresence initial={false}>
          {brief.roomLeft > 0 ? (
            <Grow key="room" as="div">
              <p className="border-t border-rule pt-3 text-xs leading-relaxed text-ink-3">
                Room for {limit}, but only {brief.brief.length} cleared the bar. Luno doesn’t fill a
                brief to look busy.
              </p>
            </Grow>
          ) : null}
        </AnimatePresence>
      </div>
    </section>
  )
}

/** Height-and-fade in and out, so the brief reflows smoothly as settings change. */
function Grow({ children, as = "li" }: { children: ReactNode; as?: "li" | "div" }) {
  const Tag = as === "li" ? m.li : m.div
  return (
    <Tag
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.26, ease }}
      className="overflow-hidden"
    >
      {children}
    </Tag>
  )
}
