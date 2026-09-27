"use client"

import { ArrowRightIcon, ArrowUpIcon, CheckIcon, SparklesIcon, XIcon } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState } from "react"

import { canOpen } from "@/lib/demo/access"
import { approve, reject, useLiveActions } from "@/lib/demo/actions-client"
import { candidates, selectBrief } from "@/lib/demo/briefs"
import { docById } from "@/lib/demo/corpus"
import { syncProgress, useNow } from "@/lib/demo/hooks"
import {
  daily,
  lastDays,
  SURFACES,
  summarize,
  topics,
  knowledgeStats,
  MINUTES_SAVED_PER_ANSWER,
} from "@/lib/demo/insights"
import { conflicts, decisions, entities } from "@/lib/demo/knowledge"
import { connectorById, halcyonTools, type AppId } from "@/lib/demo/providers"
import { useStore } from "@/lib/demo/store"
import { DEMO_NOW, ago, fmtLongDate, greeting } from "@/lib/demo/time"
import { cn } from "@/lib/utils"

import { BarList, StackedColumns, StatTile, type Series } from "../charts/charts"
import { AppIcon, LogoTile } from "../common/logos"
import { MuseMark } from "../common/person"
import { PageBody, Panel, PanelHeader, Pill } from "../common/page"
import { useAppSession } from "../shell/session-context"

const SERIES: Series[] = SURFACES.map((s, i) => ({
  key: s.key,
  label: s.label,
  color: `var(--viz-${i + 1})`,
}))

export function HomeView({ welcome }: { welcome: boolean }) {
  const { people, base, workspace } = useAppSession()
  const me = people.tom
  const first = me.name.split(" ")[0]
  const [showWelcome, setShowWelcome] = useState(welcome)
  const actions = useLiveActions()
  const pending = actions.filter((a) => a.status === "proposed" && a.approver === "tom")

  return (
    <PageBody wide>
      {showWelcome ? (
        <div className="mb-8 flex items-start gap-4 rounded-lg border border-rule bg-paper-raised p-4 motion-safe:animate-rise-in sm:p-5">
          <MuseMark size="md" />
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold">Welcome to {workspace.name}’s shared memory</p>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-2">
              Three things to try: ask anything with{" "}
              <kbd className="rounded border border-rule-strong px-1 font-mono text-[11px]">⌘J</kbd>
              , open <em>Inside Muse</em> on any answer to see how it was built, and approve the
              follow-ups waiting in Actions.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowWelcome(false)}
            aria-label="Dismiss"
            className="text-ink-3 hover:text-ink"
          >
            <XIcon className="size-4" />
          </button>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] lg:items-end">
        <div>
          <p className="font-mono text-[11px] tracking-[0.08em] text-ink-3 uppercase">
            {fmtLongDate(DEMO_NOW)}
          </p>
          <h1 className="mt-2 font-serif text-[2.25rem] leading-[1.05] tracking-[-0.025em] sm:text-[2.75rem]">
            {greeting()}, {first}.
          </h1>
          <p className="mt-2 text-[15px] text-ink-2">
            Muse read {knowledgeStats.learnedToday.toLocaleString("en-US")} new things since
            yesterday.{" "}
            {pending.length ? (
              <>
                <Link
                  href={`${base}/actions`}
                  className="text-ink underline decoration-rule-strong underline-offset-4 hover:decoration-signal"
                >
                  {pending.length} {pending.length === 1 ? "follow-up needs" : "follow-ups need"}{" "}
                  you
                </Link>
                .
              </>
            ) : (
              "Nothing needs you right now."
            )}
          </p>
        </div>
        <InlineAsk />
      </div>

      <div className="mt-8 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <BriefPanel />
        <ApprovalsPanel />
      </div>

      <Kpis />

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel>
          <PanelHeader
            title="Questions answered"
            meta="last 30 days · by where they were asked"
            action={
              <Link href={`${base}/insights`} className="text-xs text-ink-3 hover:text-ink">
                Insights →
              </Link>
            }
          />
          <div className="px-4 pt-3 pb-4">
            <StackedColumns
              data={lastDays(30)}
              series={SERIES}
              label="Questions answered per day, by surface, last 30 days"
            />
          </div>
        </Panel>
        <Panel>
          <PanelHeader title="What people ask about" meta="last 30 days" />
          <div className="px-4 py-4">
            <BarList items={topics.slice(0, 7).map((t) => ({ label: t.label, value: t.count }))} />
          </div>
        </Panel>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <ChangesPanel />
        <SourcesPanel />
      </div>
    </PageBody>
  )
}

function InlineAsk() {
  const { base } = useAppSession()
  const router = useRouter()
  const [q, setQ] = useState("")
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (q.trim()) router.push(`${base}/ask?q=${encodeURIComponent(q.trim())}`)
      }}
      className="flex h-11 items-center gap-2 rounded-lg border border-rule-strong bg-paper-raised pr-1.5 pl-3 shadow-[0_1px_2px_rgb(21_20_18/0.04),0_12px_30px_-18px_rgb(21_20_18/0.3)] focus-within:border-ink-3"
    >
      <MuseMark size="xs" />
      <label htmlFor="home-ask" className="sr-only">
        Ask Muse
      </label>
      <input
        id="home-ask"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Ask Muse anything…"
        className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-ink-3"
      />
      <button
        type="submit"
        aria-label="Ask"
        disabled={!q.trim()}
        className="inline-flex size-8 items-center justify-center rounded-md bg-ink text-paper disabled:bg-paper-sunken disabled:text-ink-3"
      >
        <ArrowUpIcon className="size-4" strokeWidth={2.25} />
      </button>
    </form>
  )
}

function BriefPanel() {
  const { people, base } = useAppSession()
  const prefs = useStore((s) => s.brief)
  const feedback = useStore((s) => s.nudges)
  const brief = selectBrief(
    candidates,
    { limit: prefs.limit, quietHours: prefs.quietHours },
    (id) => people[id].name,
  )
  const channel =
    prefs.channel === "teams"
      ? "Teams"
      : prefs.channel === "email"
        ? "email"
        : prefs.channel === "web"
          ? "your inbox"
          : "Slack"

  return (
    <Panel>
      <PanelHeader
        title="Your brief"
        meta={`08:30 · sent to ${channel}`}
        action={
          <Link href={`${base}/briefs`} className="text-xs text-ink-3 hover:text-ink">
            {brief.sent} of {candidates.length} sent →
          </Link>
        }
      />
      <ol className="divide-y divide-rule">
        {brief.brief.map((c, i) => (
          <li
            key={c.id}
            className={cn(
              "grid grid-cols-[1.75rem_minmax(0,1fr)] gap-3 px-4 py-3.5",
              feedback[c.id] === "dismiss" && "opacity-50",
            )}
          >
            <span className="pt-0.5 font-mono text-[11px] text-ink-3 tabular-nums">
              {String(i + 1).padStart(2, "0")}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <AppIcon app={c.app} className="size-3.5" />
                <span className="text-sm font-semibold">{c.label}</span>
                <Pill tone={c.kind === "Promise" || c.kind === "Risk" ? "signal" : "neutral"}>
                  {c.kind}
                </Pill>
              </div>
              <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{c.text}</p>
              <Link
                href={c.href ? `${base}/${c.href}` : `${base}/ask?q=${encodeURIComponent(c.label)}`}
                className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-ink hover:text-signal"
              >
                {c.action}
                <ArrowRightIcon className="size-3" strokeWidth={2} />
              </Link>
            </div>
          </li>
        ))}
      </ol>
      <p className="border-t border-rule px-4 py-2.5 font-mono text-[11px] text-ink-3">
        {brief.held.length} held back: below the bar, owned by someone else, or inside quiet hours.
      </p>
    </Panel>
  )
}

function ApprovalsPanel() {
  const { base } = useAppSession()
  const actions = useLiveActions()
  const mine = actions.filter(
    (a) =>
      a.approver === "tom" &&
      (a.status === "proposed" ||
        a.status === "executing" ||
        (a.status === "succeeded" && a.decidedBy === "tom")),
  )

  return (
    <Panel>
      <PanelHeader
        title="Waiting for your yes"
        meta="nothing runs until you approve"
        action={
          <Link href={`${base}/actions`} className="text-xs text-ink-3 hover:text-ink">
            All actions →
          </Link>
        }
      />
      {mine.length === 0 ? (
        <p className="px-4 py-6 text-[13px] text-ink-3">You’re all caught up.</p>
      ) : (
        <ul className="divide-y divide-rule">
          {mine.slice(0, 4).map((a) => (
            <li key={a.id} className="px-4 py-3.5">
              <div className="flex items-center gap-2">
                <AppIcon app={a.app} className="size-3.5" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{a.title}</span>
                {a.external ? <Pill tone="signal">External</Pill> : null}
              </div>
              <p className="mt-1.5 line-clamp-2 border-l-2 border-rule-strong pl-2.5 text-[13px] leading-relaxed text-ink-2">
                {a.preview.body}
              </p>
              <div className="mt-2.5 flex items-center gap-2">
                {a.status === "succeeded" ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-ok">
                    <CheckIcon className="size-3.5" strokeWidth={2.5} /> {a.result ?? "Done"}
                  </span>
                ) : a.status === "executing" ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-ink-2">
                    <span className="size-3 animate-spin rounded-full border-[1.5px] border-rule-strong border-t-ink" />{" "}
                    Running once…
                  </span>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => approve(a.id)}
                      className="h-7 rounded-md bg-ink px-2.5 text-xs font-medium text-paper hover:opacity-90"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => reject(a.id)}
                      className="h-7 rounded-md px-2.5 text-xs text-ink-3 hover:bg-paper-sunken hover:text-ink"
                    >
                      Not now
                    </button>
                    <Link
                      href={`${base}/actions?open=${a.id}`}
                      className="ml-auto text-xs text-ink-3 hover:text-ink"
                    >
                      Details
                    </Link>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

function Kpis() {
  const week = summarize(7)
  const month = summarize(30)
  const trend = daily.slice(-12).map((d) => d.total)
  const helpfulTrend = daily.slice(-12).map((d) => d.helpful)
  const conflictState = useStore((s) => s.conflicts)
  const open = conflicts.filter(
    (c) =>
      c.status === "open" && !["resolved", "dismissed"].includes(conflictState[c.id]?.state ?? ""),
  ).length
  return (
    <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-rule bg-rule lg:grid-cols-4">
      <StatTile
        label="Questions answered this week"
        value={week.questions.toLocaleString("en-US")}
        delta={week.delta}
        note="vs last week"
        trend={trend}
      />
      <StatTile
        label="Rated helpful"
        value={`${Math.round(week.helpful * 100)}%`}
        note={`${(month.citationCoverage * 100).toFixed(1)}% of claims cited`}
        trend={helpfulTrend}
      />
      <StatTile
        label="Hours saved, estimated"
        value={week.hoursSaved.toLocaleString("en-US")}
        note={`at ${MINUTES_SAVED_PER_ANSWER} min per answer`}
      />
      <StatTile label="Open conflicts" value={String(open)} note="sources that disagree" />
    </div>
  )
}

type Change = {
  at: string
  kind: string
  text: string
  app: AppId
  href: string
  tone?: "signal" | "ok"
}

function ChangesPanel() {
  const { base } = useAppSession()
  const noticed: Change[] = [
    {
      at: "2026-09-24T08:48",
      kind: "Conflict",
      text: "Free trial: 14 days on the pricing page, 30 in the sales playbook",
      app: "notion",
      href: "/conflicts",
      tone: "signal",
    },
    {
      at: "2026-09-24T08:31",
      kind: "Rule ran",
      text: "ATL-224 created to schedule the second load test",
      app: "linear",
      href: "/knowledge/atlas",
    },
    {
      at: "2026-09-23T18:40",
      kind: "Proposal",
      text: "Second load test could run Mon, Sep 28 if the flag is green",
      app: "slack",
      href: "/knowledge/atlas",
    },
    {
      at: "2026-09-23T15:30",
      kind: "Change",
      text: "Retry queue partitions raised from 8 to 12",
      app: "github",
      href: "/knowledge/atlas",
    },
    {
      at: "2026-09-22T16:40",
      kind: "Change",
      text: "Acme order form v3 includes SSO at the Team price",
      app: "docs",
      href: "/knowledge/acme",
    },
  ]
  const items: Change[] = [
    ...noticed,
    ...decisions
      .filter(
        (d) =>
          d.date >= "2026-09-16" &&
          d.status !== "superseded" &&
          canOpen("tom", docById[d.source].acl),
      )
      .map<Change>((d) => ({
        at: `${d.date}T09:00`,
        kind: d.status === "proposed" ? "Proposal" : "Decision",
        text: d.title,
        app: docById[d.source].app,
        href: d.entity ? `/knowledge/${d.entity}` : "/decisions",
        tone: d.status === "current" ? "ok" : undefined,
      })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 8)

  return (
    <Panel>
      <PanelHeader
        title="What changed this week"
        meta="decisions, facts and conflicts Muse noticed"
        action={
          <Link href={`${base}/decisions`} className="text-xs text-ink-3 hover:text-ink">
            Decision log →
          </Link>
        }
      />
      <ol className="divide-y divide-rule">
        {items.map((c) => (
          <li key={c.at + c.text}>
            <Link
              href={`${base}${c.href}`}
              className="grid grid-cols-[4.5rem_6rem_minmax(0,1fr)] items-baseline gap-3 px-4 py-2.5 transition-colors hover:bg-paper-sunken/60"
            >
              <span className="font-mono text-[11px] text-ink-3 tabular-nums">{ago(c.at)}</span>
              <span
                className={cn(
                  "font-mono text-[10px] tracking-[0.06em] uppercase",
                  c.tone === "signal" ? "text-signal" : c.tone === "ok" ? "text-ok" : "text-ink-3",
                )}
              >
                {c.kind}
              </span>
              <span className="flex min-w-0 items-center gap-2 text-[13px] text-ink-2">
                <AppIcon app={c.app} className="size-3.5 shrink-0" />
                <span className="truncate">{c.text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2 border-t border-rule px-4 py-3">
        {entities.slice(0, 5).map((e) => (
          <Link
            key={e.id}
            href={`${base}/knowledge/${e.id}`}
            className="inline-flex h-7 items-center gap-1.5 rounded-full border border-rule px-2.5 text-xs text-ink-2 hover:border-rule-strong hover:text-ink"
          >
            <span
              className={cn(
                "size-1.5 rounded-full",
                e.health === "on-track"
                  ? "bg-ok"
                  : e.health === "blocked"
                    ? "bg-signal"
                    : "bg-warn",
              )}
            />
            {e.name}
          </Link>
        ))}
      </div>
    </Panel>
  )
}

function SourcesPanel() {
  const { base, connections } = useAppSession()
  const now = useNow()
  const connected = halcyonTools.filter((id) => connections[id])
  const missing = halcyonTools.filter((id) => !connections[id])

  return (
    <Panel>
      <PanelHeader
        title="Sources"
        meta={`${connected.length} connected`}
        action={
          <Link href={`${base}/connections`} className="text-xs text-ink-3 hover:text-ink">
            Manage →
          </Link>
        }
      />
      <ul className="divide-y divide-rule">
        {connected.map((id) => {
          const c = connectorById[id]
          const p = syncProgress(connections[id]?.at ?? 0, now)
          const syncing = now > 0 && p < 1
          return (
            <li key={id} className="flex items-center gap-3 px-4 py-2.5">
              <LogoTile id={id} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-medium">{c.name}</p>
                <p className="truncate font-mono text-[11px] text-ink-3">
                  {syncing
                    ? `Reading history · ${Math.round(p * 100)}%`
                    : `${c.documents.toLocaleString("en-US")} ${c.unit} · fresh within ${c.lag}`}
                </p>
              </div>
              <span
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  syncing ? "live-dot bg-signal text-signal" : "bg-ok",
                )}
              />
            </li>
          )
        })}
        {missing.map((id) => (
          <li key={id} className="flex items-center gap-3 px-4 py-2.5">
            <LogoTile id={id} size="sm" className="opacity-60" />
            <p className="min-w-0 flex-1 text-[13px] text-ink-3">{connectorById[id].name}</p>
            <Link
              href={`${base}/connections?connect=${id}`}
              className="inline-flex items-center gap-1 text-xs font-medium text-ink hover:text-signal"
            >
              <SparklesIcon className="size-3" strokeWidth={2} />
              Connect
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  )
}
