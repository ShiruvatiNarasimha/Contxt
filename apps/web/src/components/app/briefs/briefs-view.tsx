"use client"

import {
  ArrowRightIcon,
  CheckIcon,
  HashIcon,
  MailIcon,
  MinusIcon,
  MonitorIcon,
  ThumbsUpIcon,
  XIcon,
} from "lucide-react"
import Link from "next/link"
import { toast } from "sonner"

import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import {
  BAR,
  candidates,
  DELIVERY_LABEL,
  NUDGE_KINDS,
  selectBrief,
  type Candidate,
  type DeliveryChannel,
} from "@/lib/demo/briefs"
import type { DocMeta } from "@/lib/demo/doc-meta"
import type { Commitment } from "@/lib/demo/knowledge"
import { setState, useStore } from "@/lib/demo/store"
import { fmtDate, until } from "@/lib/demo/time"
import { cn } from "@/lib/utils"

import { AppIcon, TeamsMark } from "../common/logos"
import { PageBody, PageHeader, Panel, PanelHeader, Pill } from "../common/page"
import { Avatar, LunoMark } from "../common/person"
import { useAppSession } from "../shell/session-context"

const CHANNEL_ICON: Record<DeliveryChannel, React.ReactNode> = {
  slack: <HashIcon className="size-3.5" strokeWidth={2.25} />,
  teams: <TeamsMark className="size-3.5" />,
  email: <MailIcon className="size-3.5" strokeWidth={1.75} />,
  web: <MonitorIcon className="size-3.5" strokeWidth={1.75} />,
}

export function BriefsView({
  commitments,
  docs,
}: {
  commitments: Commitment[]
  docs: Record<string, DocMeta>
}) {
  const { people, base } = useAppSession()
  const prefs = useStore((s) => s.brief)
  const feedback = useStore((s) => s.nudges)
  const enabled = candidates.filter((c) => prefs.kinds[c.kind] !== false)
  const brief = selectBrief(
    enabled,
    { limit: prefs.limit, quietHours: prefs.quietHours },
    (id) => people[id].name,
  )
  const first = people.tom.name.split(" ")[0]

  const setPrefs = (patch: Partial<typeof prefs>) =>
    setState((s) => ({ ...s, brief: { ...s.brief, ...patch } }))
  const rate = (c: Candidate, v: "useful" | "dismiss" | "less") => {
    setState((s) => ({ ...s, nudges: { ...s.nudges, [c.id]: v } }))
    toast(
      v === "useful"
        ? "Noted: more like this"
        : v === "less"
          ? `Fewer “${c.kind}” nudges from now on`
          : "Dismissed",
      {
        description:
          v === "less" ? "Luno lowers the weight for this kind, for you only." : undefined,
      },
    )
  }

  return (
    <PageBody wide>
      <PageHeader
        title="Briefs"
        description="Luno notices what’s about to go wrong and tells the one person who can fix it. Everything else waits, goes to whoever owns it, or never gets sent."
      />

      <div className="mt-8 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Panel>
            <PanelHeader
              title={`${first}’s brief`}
              meta={`Thu 08:30 · ${DELIVERY_LABEL[prefs.channel]}`}
              action={
                <span className="font-mono text-[11px] text-ink-3">
                  {brief.sent} sent · {brief.held.length} held
                </span>
              }
            />
            <div className="p-4">
              <div className="rounded-lg border border-rule bg-paper p-4">
                <div className="flex items-center gap-2.5">
                  <LunoMark size="md" />
                  <div>
                    <p className="flex items-center gap-2 text-[13px] font-semibold">
                      Luno <span className="text-ink-3">{CHANNEL_ICON[prefs.channel]}</span>
                    </p>
                    <p className="font-mono text-[11px] text-ink-3">08:30</p>
                  </div>
                </div>
                <p className="mt-3 text-[15px] leading-relaxed">
                  Good morning, {first}.{" "}
                  {brief.brief.length === 0
                    ? "Nothing needs you today."
                    : `${brief.brief.length === 1 ? "One thing" : `${["", "", "Two", "Three", "Four", "Five", "Six"][brief.brief.length]} things`} for today:`}
                </p>
                <ol className="mt-3 space-y-3">
                  {brief.brief.map((c, i) => (
                    <li
                      key={c.id}
                      className={cn("flex gap-3", feedback[c.id] === "dismiss" && "opacity-40")}
                    >
                      <span className="w-4 shrink-0 pt-0.5 font-mono text-[11px] text-ink-3">
                        {i + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 text-[13px] font-semibold">
                          <AppIcon app={c.app} className="size-3.5" />
                          {c.label}
                        </p>
                        <p className="mt-0.5 text-[13px] leading-relaxed text-ink-2">{c.text}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1">
                          <Link
                            href={
                              c.href
                                ? `${base}/${c.href}`
                                : `${base}/ask?q=${encodeURIComponent(c.label)}`
                            }
                            className="mr-2 inline-flex items-center gap-1 text-xs font-medium hover:text-signal"
                          >
                            {c.action} <ArrowRightIcon className="size-3" strokeWidth={2} />
                          </Link>
                          <FeedbackButton
                            active={feedback[c.id] === "useful"}
                            onClick={() => rate(c, "useful")}
                            label="Useful"
                          >
                            <ThumbsUpIcon className="size-3" strokeWidth={1.75} />
                          </FeedbackButton>
                          <FeedbackButton
                            active={feedback[c.id] === "less"}
                            onClick={() => rate(c, "less")}
                            label="Less like this"
                          >
                            <MinusIcon className="size-3" strokeWidth={2} />
                          </FeedbackButton>
                          <FeedbackButton
                            active={feedback[c.id] === "dismiss"}
                            onClick={() => rate(c, "dismiss")}
                            label="Dismiss"
                          >
                            <XIcon className="size-3" strokeWidth={2} />
                          </FeedbackButton>
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
                {brief.pings.length ? (
                  <p className="mt-3 border-t border-rule pt-3 text-xs text-ink-3">
                    Also pinged overnight: {brief.pings.map((p) => p.label).join(", ")}.
                  </p>
                ) : null}
              </div>
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              title="Everything Luno considered"
              meta={`${candidates.length} candidates · bar ${BAR.toFixed(2)}`}
            />
            <ol className="divide-y divide-rule">
              {[...candidates]
                .sort((a, b) => b.score - a.score)
                .map((c) => {
                  const outcome = prefs.kinds[c.kind] === false ? "off" : brief.outcome[c.id]
                  const held = brief.held.find((h) => h.candidate.id === c.id)
                  return (
                    <li
                      key={c.id}
                      className="grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-3 px-4 py-2.5 sm:grid-cols-[minmax(0,1fr)_8rem_7.5rem]"
                    >
                      <div className="min-w-0">
                        <p className="flex min-w-0 items-center gap-2 text-[13px]">
                          <AppIcon app={c.app} className="size-3.5 shrink-0" />
                          <span className="truncate">{c.label}</span>
                        </p>
                        <p className="mt-0.5 truncate text-xs text-ink-3">
                          {outcome === "off"
                            ? "You turned this kind off."
                            : (held?.reason ?? `${c.kind} · sent in the brief`)}
                        </p>
                      </div>
                      <span className="hidden items-center gap-2 sm:flex">
                        <span className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-rule">
                          <span
                            className={cn(
                              "absolute inset-y-0 left-0 rounded-full",
                              c.score >= BAR ? "bg-ink" : "bg-ink-3/50",
                            )}
                            style={{ width: `${c.score * 100}%` }}
                          />
                          <span
                            aria-hidden
                            className="absolute inset-y-0 w-px bg-signal"
                            style={{ left: `${BAR * 100}%` }}
                          />
                        </span>
                        <span className="w-8 text-right font-mono text-[11px] text-ink-3 tabular-nums">
                          {c.score.toFixed(2)}
                        </span>
                      </span>
                      <span className="justify-self-end">
                        {outcome === "brief" ? (
                          <Pill tone="ok">
                            <CheckIcon className="size-2.5" strokeWidth={3} /> In brief
                          </Pill>
                        ) : outcome === "ping" ? (
                          <Pill tone="signal">Pinged</Pill>
                        ) : outcome === "routed" ? (
                          <Pill tone="neutral">
                            To {c.owner ? people[c.owner].name.split(" ")[0] : "owner"}
                          </Pill>
                        ) : outcome === "off" ? (
                          <Pill tone="muted">Off</Pill>
                        ) : (
                          <Pill tone="muted">Held</Pill>
                        )}
                      </span>
                    </li>
                  )
                })}
            </ol>
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel id="settings" className="scroll-mt-20">
            <PanelHeader title="Your settings" meta="only you see these" />
            <div className="space-y-5 px-4 py-4">
              <div>
                <div className="flex items-center justify-between text-[13px]">
                  <label htmlFor="limit" className="font-medium">
                    Daily limit
                  </label>
                  <span className="font-mono text-[11px] text-ink-3">{prefs.limit} a day</span>
                </div>
                <Slider
                  id="limit"
                  min={1}
                  max={6}
                  step={1}
                  value={[prefs.limit]}
                  onValueChange={([v]) => setPrefs({ limit: v })}
                  className="mt-3"
                />
                <p className="mt-2 text-xs text-ink-3">
                  Nothing below the bar is sent, however much room is left.
                </p>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-rule pt-4">
                <div>
                  <p className="text-[13px] font-medium">Quiet hours</p>
                  <p className="text-xs text-ink-3">
                    {prefs.quietFrom}–{prefs.quietTo}. Overnight alerts wait for the brief, unless
                    they need you now.
                  </p>
                </div>
                <Switch
                  checked={prefs.quietHours}
                  onCheckedChange={(v) => setPrefs({ quietHours: v })}
                  aria-label="Quiet hours"
                />
              </div>
              <div className="border-t border-rule pt-4">
                <p className="text-[13px] font-medium">Deliver to</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {(Object.keys(DELIVERY_LABEL) as DeliveryChannel[]).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      aria-pressed={prefs.channel === ch}
                      onClick={() => setPrefs({ channel: ch })}
                      className={cn(
                        "flex items-center gap-2 rounded-md border px-3 py-2 text-left text-[13px] transition-colors",
                        prefs.channel === ch
                          ? "border-ink bg-paper-raised shadow-[inset_0_0_0_1px_var(--ink)]"
                          : "border-rule-strong hover:border-ink-3",
                      )}
                    >
                      <span className="text-ink-3">{CHANNEL_ICON[ch]}</span>
                      {DELIVERY_LABEL[ch]}
                    </button>
                  ))}
                </div>
              </div>
              <div className="border-t border-rule pt-4">
                <p className="text-[13px] font-medium">What Luno may bring up</p>
                <ul className="mt-2 divide-y divide-rule">
                  {NUDGE_KINDS.map((k) => (
                    <li key={k.kind} className="flex items-center justify-between gap-3 py-2">
                      <span>
                        <span className="block text-[13px]">{k.kind}</span>
                        <span className="block text-xs text-ink-3">{k.detail}</span>
                      </span>
                      <Switch
                        checked={prefs.kinds[k.kind] !== false}
                        onCheckedChange={(v) =>
                          setPrefs({ kinds: { ...prefs.kinds, [k.kind]: v } })
                        }
                        aria-label={k.kind}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Panel>

          <Panel>
            <PanelHeader title="Promises" meta="found in meetings and threads" />
            <ul className="divide-y divide-rule">
              {commitments.map((c) => {
                const doc = docs[c.source]
                return (
                  <li key={c.id} className="px-4 py-3">
                    <div className="flex items-start gap-2.5">
                      <Avatar person={people[c.owner]} size="sm" className="mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <p
                          className={cn(
                            "text-[13px]",
                            c.status === "done" && "text-ink-3 line-through",
                          )}
                        >
                          <span className="font-medium">
                            {c.owner === "tom" ? "You" : people[c.owner].name.split(" ")[0]}
                          </span>{" "}
                          → {c.text}
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-3">
                          <span className={cn(c.status === "overdue" && "text-signal")}>
                            {c.status === "done"
                              ? "Done"
                              : `Due ${fmtDate(c.due)} · ${until(c.due)}`}
                          </span>
                          {doc ? (
                            <a
                              href={doc.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 hover:text-ink"
                            >
                              <AppIcon app={doc.app} className="size-3" />
                              {doc.title}
                            </a>
                          ) : null}
                        </p>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          </Panel>
        </div>
      </div>
    </PageBody>
  )
}

function FeedbackButton({
  active,
  onClick,
  label,
  children,
}: {
  active: boolean
  onClick: () => void
  label: string
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={label}
      aria-label={label}
      className={cn(
        "inline-flex size-6 items-center justify-center rounded-md transition-colors hover:bg-paper-sunken",
        active ? "text-ink" : "text-ink-3",
      )}
    >
      {children}
    </button>
  )
}
