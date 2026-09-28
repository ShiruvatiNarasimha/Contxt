"use client"

import { ArrowLeftIcon, ArrowUpRightIcon, HistoryIcon, MessageSquareTextIcon } from "lucide-react"
import Link from "next/link"
import { useState } from "react"

import type { DocMeta } from "@/lib/demo/doc-meta"
import type { Entity, Fact, TimelineEvent } from "@/lib/demo/knowledge"
import { DEMO_TODAY, addDays, dayNumber, fmtDate, fmtDay } from "@/lib/demo/time"
import { cn } from "@/lib/utils"

import { AppIcon } from "../common/logos"
import { PageBody, Panel, PanelHeader, Pill } from "../common/page"
import { Avatar } from "../common/person"
import { useAppSession } from "../shell/session-context"

const HEALTH: Record<Entity["health"], { label: string; tone: "ok" | "signal" | "neutral" }> = {
  "on-track": { label: "On track", tone: "ok" },
  "at-risk": { label: "At risk", tone: "signal" },
  blocked: { label: "Blocked", tone: "signal" },
  done: { label: "Done", tone: "neutral" },
}

const KIND_LABEL: Record<Entity["kind"], string> = {
  project: "Project",
  customer: "Customer",
  topic: "Topic",
}

type FactState = "current" | "was" | "proposed" | "open" | "done" | "disputed"

/** What was true on `asOf`, from what Luno could have known by then. */
function factsAsOf(facts: Fact[], asOf: string, docs: Record<string, DocMeta>) {
  const known = facts.filter(
    (f) => (docs[f.source]?.date.slice(0, 10) ?? "9999") <= asOf && f.from <= asOf,
  )
  const seen = new Set<string>()
  const rows: { fact: Fact; state: FactState }[] = []
  // Newest first, one row per predicate and value.
  for (const f of [...known].sort((a, b) => b.from.localeCompare(a.from))) {
    const key = `${f.predicate}|${f.value}`
    if (seen.has(key)) continue
    seen.add(key)
    const ended = Boolean(f.to && f.to <= asOf)
    // A proposal that ended became a decision (or died); the decision row covers it.
    if (ended && f.status === "proposed") continue
    // Stored status is today’s; on an earlier day a now-superseded fact was still current.
    const state: FactState = ended ? "was" : f.status === "superseded" ? "current" : f.status
    rows.push({ fact: f, state })
  }
  // Keep the entity’s own order of predicates (launch date before risks, and so on).
  const order: FactState[] = ["current", "open", "proposed", "disputed", "done", "was"]
  const rank = (predicate: string) => facts.findIndex((f) => f.predicate === predicate)
  return rows.sort(
    (a, b) =>
      rank(a.fact.predicate) - rank(b.fact.predicate) ||
      order.indexOf(a.state) - order.indexOf(b.state),
  )
}

export function EntityView({ entity, docs }: { entity: Entity; docs: Record<string, DocMeta> }) {
  const { base, people } = useAppSession()
  const dates = [...new Set(entity.timeline.map((e) => e.date))].sort()
  const start = dates[0] ?? addDays(DEMO_TODAY, -60)
  const end = dates.at(-1) && dates.at(-1)! > DEMO_TODAY ? dates.at(-1)! : DEMO_TODAY
  const [asOf, setAsOf] = useState(DEMO_TODAY)
  const span = Math.max(1, dayNumber(end) - dayNumber(start))
  const pos = (d: string) => ((dayNumber(d) - dayNumber(start)) / span) * 100
  const facts = factsAsOf(entity.facts, asOf, docs)
  const traveling = asOf !== DEMO_TODAY
  const health = HEALTH[entity.health]

  return (
    <PageBody wide>
      <Link
        href={`${base}/knowledge`}
        className="inline-flex items-center gap-1.5 text-[13px] text-ink-3 hover:text-ink"
      >
        <ArrowLeftIcon className="size-3.5" strokeWidth={2} />
        Projects & customers
      </Link>

      <div className="mt-4 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone="muted">{KIND_LABEL[entity.kind]}</Pill>
            <Pill tone={health.tone}>{health.label}</Pill>
          </div>
          <h1 className="mt-3 font-serif text-[2.5rem] leading-[1.02] tracking-[-0.025em] sm:text-[3rem]">
            {entity.name}
          </h1>
          <p className="mt-2 max-w-[62ch] text-[15px] leading-relaxed text-ink-2">
            {entity.tagline}
          </p>
          <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-3">
            <span className="inline-flex items-center gap-1.5">
              <Avatar person={people[entity.owner]} size="xs" /> {people[entity.owner].name}, owner
            </span>
            <span>{entity.status}</span>
            {entity.metrics?.map((m) => (
              <span key={m.label}>
                {m.label} <span className="text-ink-2">{m.value}</span>
              </span>
            ))}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Link
            href={`${base}/ask?q=${encodeURIComponent(`What changed on ${entity.name} since Monday?`)}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-rule-strong bg-paper-raised px-3 text-[13px] hover:border-ink-3"
          >
            <HistoryIcon className="size-3.5" strokeWidth={1.75} />
            Catch me up
          </Link>
          <Link
            href={`${base}/ask?q=${encodeURIComponent(entity.kind === "customer" ? `Prep me for the ${entity.name} renewal call` : `Why did ${entity.name} slip to Oct 14?`)}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-ink px-3 text-[13px] font-medium text-paper hover:opacity-90"
          >
            <MessageSquareTextIcon className="size-3.5" strokeWidth={1.75} />
            Ask about {entity.name}
          </Link>
        </div>
      </div>

      {/* Time travel: scrub to any day and see what Luno knew then. */}
      <Panel className="mt-8">
        <PanelHeader
          title="What we knew"
          meta={traveling ? `as of ${fmtDate(asOf)}` : "today"}
          action={
            traveling ? (
              <button
                type="button"
                onClick={() => setAsOf(DEMO_TODAY)}
                className="text-xs text-ink-3 hover:text-ink"
              >
                Back to today
              </button>
            ) : null
          }
        />
        <div className="px-4 pt-5 pb-4">
          <div className="relative h-10">
            <div className="absolute inset-x-0 top-[18px] h-px bg-rule-strong" />
            <div
              className="absolute top-[17px] left-0 h-[3px] rounded-full bg-ink"
              style={{ width: `${Math.min(100, pos(asOf))}%` }}
            />
            {entity.timeline.map((e) => (
              <button
                key={e.date + e.text}
                type="button"
                title={`${fmtDate(e.date)} · ${e.text}`}
                onClick={() => setAsOf(e.date > DEMO_TODAY ? DEMO_TODAY : e.date)}
                className={cn(
                  "absolute top-[12px] size-3 -translate-x-1/2 rounded-full border-2 border-paper-raised transition-transform hover:scale-125",
                  e.date > DEMO_TODAY
                    ? "bg-rule-strong"
                    : e.kind === "decision"
                      ? "bg-ink"
                      : e.kind === "risk"
                        ? "bg-signal"
                        : "bg-ink-3",
                )}
                style={{ left: `${pos(e.date)}%` }}
                aria-label={`Jump to ${fmtDate(e.date)}: ${e.text}`}
              />
            ))}
            <span
              className="absolute top-0 -translate-x-1/2 font-mono text-[10px] text-ink-3"
              style={{ left: `${pos(DEMO_TODAY)}%` }}
            >
              today
            </span>
          </div>
          <label className="sr-only" htmlFor="asof">
            Date
          </label>
          <input
            id="asof"
            type="range"
            min={0}
            max={dayNumber(DEMO_TODAY) - dayNumber(start)}
            value={dayNumber(asOf) - dayNumber(start)}
            onChange={(e) => setAsOf(addDays(start, Number(e.target.value)))}
            className="mt-2 h-1 w-full cursor-pointer appearance-none rounded-full bg-rule-strong [&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-paper-raised [&::-moz-range-thumb]:bg-ink [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-paper-raised [&::-webkit-slider-thumb]:bg-ink [&::-webkit-slider-thumb]:shadow-[0_1px_3px_rgb(21_20_18/0.35)]"
            style={{ width: `${pos(DEMO_TODAY)}%` }}
          />
          <div className="mt-1 flex justify-between font-mono text-[10px] text-ink-3">
            <span>{fmtDay(start)}</span>
            <span>{fmtDay(end)}</span>
          </div>
        </div>
        <div className="grid grid-cols-1 border-t border-rule lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div className="border-rule lg:border-r">
            <p className="px-4 pt-4 font-mono text-[11px] tracking-[0.06em] text-ink-3 uppercase">
              Facts, with their sources
            </p>
            {facts.length === 0 ? (
              <p className="px-4 py-6 text-[13px] text-ink-3">
                Nothing was known yet on {fmtDate(asOf)}.
              </p>
            ) : (
              <ul className="mt-2">
                {facts.map(({ fact, state }) => {
                  const d = docs[fact.source]
                  return (
                    <li
                      key={fact.predicate + fact.value + fact.source}
                      className="grid grid-cols-[8rem_minmax(0,1fr)] gap-3 border-t border-rule px-4 py-2.5 text-[13px] first:border-t-0"
                    >
                      <span className="text-ink-3">{fact.predicate}</span>
                      <span className="min-w-0">
                        <span
                          className={cn(
                            state === "was"
                              ? "text-ink-3 line-through decoration-signal/70"
                              : "text-ink",
                            state === "current" && "font-medium",
                          )}
                        >
                          {fact.value}
                        </span>
                        {state !== "current" ? (
                          <span
                            className={cn(
                              "ml-2 font-mono text-[10px] uppercase",
                              state === "proposed" || state === "disputed"
                                ? "text-signal"
                                : "text-ink-3",
                            )}
                          >
                            {state === "was" ? "replaced" : state}
                          </span>
                        ) : null}
                        {d ? (
                          <a
                            href={d.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-ink-3 hover:text-ink"
                          >
                            <AppIcon app={d.app} className="size-3 shrink-0" />
                            <span className="truncate">{d.title}</span>
                            <span className="shrink-0 font-mono text-[10px]">{fmtDay(d.date)}</span>
                          </a>
                        ) : null}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
          <div>
            <p className="px-4 pt-4 font-mono text-[11px] tracking-[0.06em] text-ink-3 uppercase">
              Timeline
            </p>
            <ol className="px-4 py-3">
              {entity.timeline.map((e, i) => (
                <TimelineRow
                  key={e.date + e.text}
                  event={e}
                  doc={docs[e.source]}
                  future={e.date > asOf}
                  last={i === entity.timeline.length - 1}
                />
              ))}
            </ol>
          </div>
        </div>
      </Panel>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Panel>
          <PanelHeader title="People" meta={`${entity.people.length}`} />
          <ul className="divide-y divide-rule">
            {entity.people.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-4 py-2.5">
                <Avatar person={people[p.id]} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium">{people[p.id].name}</p>
                  <p className="truncate text-xs text-ink-3">{people[p.id].role}</p>
                </div>
                <span className="shrink-0 text-xs text-ink-2">{p.role}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel>
          <PanelHeader title="Documents" meta="that you can open" />
          <ul className="divide-y divide-rule">
            {[...new Set([...entity.timeline.map((e) => e.source), ...entity.related])]
              .map((id) => docs[id])
              .filter(Boolean)
              .slice(0, 8)
              .map((d) => (
                <li key={d.id}>
                  <a
                    href={d.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-paper-sunken/60"
                  >
                    <AppIcon app={d.app} className="size-3.5 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px]">{d.title}</span>
                      <span className="block truncate font-mono text-[11px] text-ink-3">
                        {d.location}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-ink-3">
                      {fmtDay(d.date)}
                    </span>
                    <ArrowUpRightIcon className="size-3.5 shrink-0 text-ink-3" />
                  </a>
                </li>
              ))}
          </ul>
        </Panel>
      </div>
    </PageBody>
  )
}

function TimelineRow({
  event,
  doc,
  future,
  last,
}: {
  event: TimelineEvent
  doc?: DocMeta
  future: boolean
  last: boolean
}) {
  const upcoming = event.kind === "upcoming"
  return (
    <li className={cn("relative flex gap-3 pb-3.5 transition-opacity", future && "opacity-35")}>
      {!last ? (
        <span aria-hidden className="absolute top-3 bottom-0 left-[3.5px] w-px bg-rule" />
      ) : null}
      <span
        className={cn(
          "relative z-10 mt-1.5 size-2 shrink-0 rounded-full",
          upcoming
            ? "border border-ink-3 bg-paper-raised"
            : event.kind === "decision"
              ? "bg-ink"
              : event.kind === "risk"
                ? "bg-signal"
                : "bg-ink-3",
        )}
      />
      <div className="min-w-0">
        <p className="font-mono text-[11px] text-ink-3">
          {fmtDate(event.date)} ·{" "}
          <span
            className={cn(
              event.kind === "decision" && "text-ink",
              event.kind === "risk" && "text-signal",
            )}
          >
            {event.kind}
          </span>
        </p>
        <p className="text-[13px] leading-snug text-ink">{event.text}</p>
        {doc ? (
          <a
            href={doc.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-0.5 inline-flex max-w-full items-center gap-1.5 text-xs text-ink-3 hover:text-ink"
          >
            <AppIcon app={doc.app} className="size-3 shrink-0" />
            <span className="truncate">{doc.title}</span>
          </a>
        ) : null}
      </div>
    </li>
  )
}
