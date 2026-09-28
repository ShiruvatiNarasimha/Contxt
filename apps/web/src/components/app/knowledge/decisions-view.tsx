"use client"

import Link from "next/link"
import { useState } from "react"

import type { DocMeta } from "@/lib/demo/doc-meta"
import { entityById, type Decision } from "@/lib/demo/knowledge"
import { fmtDate } from "@/lib/demo/time"
import { cn } from "@/lib/utils"

import { AppIcon } from "../common/logos"
import { PageBody, PageHeader, Pill } from "../common/page"
import { Avatar } from "../common/person"
import { useAppSession } from "../shell/session-context"

type Filter = "all" | Decision["status"]

export function DecisionsView({
  decisions,
  docs,
}: {
  decisions: Decision[]
  docs: Record<string, DocMeta>
}) {
  const { base, people } = useAppSession()
  const [filter, setFilter] = useState<Filter>("all")
  const list = [...decisions]
    .filter((d) => filter === "all" || d.status === filter)
    .sort((a, b) => b.date.localeCompare(a.date))
  const months = [...new Set(list.map((d) => d.date.slice(0, 7)))]
  const monthName = (ym: string) =>
    new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1)).toLocaleString(
      "en-US",
      { month: "long", year: "numeric", timeZone: "UTC" },
    )

  return (
    <PageBody>
      <PageHeader
        title="Decisions"
        description="Built by Luno from meetings, threads and tickets as they happen: what was decided, by whom, when, and why. When a decision is reversed, the old one stays, marked as replaced."
      />
      <div className="mt-6 flex flex-wrap gap-1.5">
        {(["all", "current", "proposed", "superseded"] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={cn(
              "h-8 rounded-full border px-3 text-[13px] capitalize transition-colors",
              filter === f
                ? "border-ink bg-ink text-paper"
                : "border-rule-strong bg-paper-raised text-ink-2 hover:border-ink-3",
            )}
          >
            {f === "all" ? "All" : f === "superseded" ? "Replaced" : f}
          </button>
        ))}
      </div>

      {months.map((m) => (
        <section key={m} className="mt-8">
          <h2 className="font-mono text-[11px] tracking-[0.08em] text-ink-3 uppercase">
            {monthName(m)}
          </h2>
          <ol className="mt-3 divide-y divide-rule rounded-lg border border-rule bg-paper-raised">
            {list
              .filter((d) => d.date.startsWith(m))
              .map((d) => {
                const doc = docs[d.source]
                const entity = d.entity ? entityById[d.entity] : null
                return (
                  <li
                    key={d.id}
                    className="grid grid-cols-1 gap-3 px-4 py-4 sm:grid-cols-[6.5rem_minmax(0,1fr)]"
                  >
                    <p className="font-mono text-[11px] text-ink-3">{fmtDate(d.date)}</p>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p
                          className={cn(
                            "text-[15px] font-medium",
                            d.status === "superseded" &&
                              "text-ink-3 line-through decoration-signal/60",
                          )}
                        >
                          {d.title}
                        </p>
                        {d.status !== "current" ? (
                          <Pill tone={d.status === "proposed" ? "signal" : "muted"}>
                            {d.status === "superseded" ? "Replaced" : "Proposed"}
                          </Pill>
                        ) : null}
                      </div>
                      <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{d.why}</p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-3">
                        <span className="inline-flex items-center gap-1.5">
                          <Avatar person={people[d.by]} size="xs" />
                          {people[d.by].name}
                        </span>
                        {doc ? (
                          <a
                            href={doc.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-w-0 items-center gap-1.5 hover:text-ink"
                          >
                            <AppIcon app={doc.app} className="size-3" />
                            <span className="truncate">{doc.title}</span>
                          </a>
                        ) : null}
                        {entity ? (
                          <Link href={`${base}/knowledge/${entity.id}`} className="hover:text-ink">
                            {entity.name} →
                          </Link>
                        ) : null}
                      </div>
                    </div>
                  </li>
                )
              })}
          </ol>
        </section>
      ))}
    </PageBody>
  )
}
