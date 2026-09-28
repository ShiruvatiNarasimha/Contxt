"use client"

import { ArrowRightIcon } from "lucide-react"
import Link from "next/link"
import { useState } from "react"

import type { Entity } from "@/lib/demo/knowledge"
import { internalIds, type PersonId } from "@/lib/demo/people"
import { knowledgeStats } from "@/lib/demo/insights"
import { cn } from "@/lib/utils"

import { PageBody, PageHeader, Pill } from "../common/page"
import { Avatar } from "../common/person"
import { useAppSession } from "../shell/session-context"

type Tab = "all" | "project" | "customer" | "topic" | "people"

const TABS: { key: Tab; label: string }[] = [
  { key: "all", label: "Everything" },
  { key: "project", label: "Projects" },
  { key: "customer", label: "Customers" },
  { key: "topic", label: "Topics" },
  { key: "people", label: "People" },
]

export function KnowledgeView({ entities }: { entities: Entity[] }) {
  const { base, people } = useAppSession()
  const [tab, setTab] = useState<Tab>("all")
  const list = entities.filter((e) => tab === "all" || e.kind === tab)
  const owners = new Map<PersonId, string[]>()
  for (const e of entities) owners.set(e.owner, [...(owners.get(e.owner) ?? []), e.name])

  return (
    <PageBody wide>
      <PageHeader
        title="Projects & customers"
        description="What Luno has learned, organised around the things your company talks about. Every fact keeps its source and is shown only to people who can open that source."
      />

      <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-rule bg-rule sm:grid-cols-4">
        {[
          ["Entities", knowledgeStats.entities],
          ["Facts with sources", knowledgeStats.facts],
          ["Decisions", knowledgeStats.decisions],
          ["Learned today", knowledgeStats.learnedToday],
        ].map(([k, v]) => (
          <div key={k} className="bg-paper-raised px-4 py-3.5">
            <dt className="text-xs text-ink-3">{k}</dt>
            <dd className="mt-1 text-lg font-semibold tracking-[-0.01em]">
              {Number(v).toLocaleString("en-US")}
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-8 flex flex-wrap gap-1 border-b border-rule">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={cn(
              "relative -mb-px h-10 px-3 text-[13px] transition-colors",
              tab === t.key
                ? "text-ink after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:bg-signal"
                : "text-ink-3 hover:text-ink",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "people" ? (
        <ul className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {internalIds.map((id) => {
            const p = people[id]
            return (
              <li key={id} className="rounded-lg border border-rule bg-paper-raised p-4">
                <div className="flex items-center gap-3">
                  <Avatar person={p} size="lg" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{p.name}</p>
                    <p className="truncate text-xs text-ink-3">
                      {p.role} · {p.team}
                    </p>
                  </div>
                </div>
                {p.expertise?.length ? (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {p.expertise.map((x) => (
                      <span
                        key={x}
                        className="rounded-full border border-rule px-2 py-0.5 text-[11px] text-ink-2"
                      >
                        {x}
                      </span>
                    ))}
                  </div>
                ) : null}
                {owners.get(id) ? (
                  <p className="mt-3 text-xs text-ink-3">Owns {owners.get(id)!.join(", ")}</p>
                ) : null}
                <Link
                  href={`${base}/ask?q=${encodeURIComponent(`What is ${p.name.split(" ")[0]} working on this week?`)}`}
                  className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-ink hover:text-signal"
                >
                  What are they working on?
                  <ArrowRightIcon className="size-3" strokeWidth={2} />
                </Link>
              </li>
            )
          })}
        </ul>
      ) : (
        <ul className="mt-6 grid grid-cols-1 gap-3 lg:grid-cols-2">
          {list.map((e) => {
            const latest = [...e.timeline].filter((t) => t.kind !== "upcoming").at(-1)
            const next = e.timeline.find((t) => t.kind === "upcoming")
            return (
              <li key={e.id}>
                <Link
                  href={`${base}/knowledge/${e.id}`}
                  className="group flex h-full flex-col rounded-lg border border-rule bg-paper-raised p-5 transition-colors hover:border-rule-strong"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-mono text-[10px] tracking-[0.08em] text-ink-3 uppercase">
                        {e.kind}
                      </p>
                      <p className="mt-1 font-serif text-[1.5rem] leading-tight tracking-[-0.01em]">
                        {e.name}
                      </p>
                    </div>
                    <Pill
                      tone={
                        e.health === "on-track" ? "ok" : e.health === "done" ? "neutral" : "signal"
                      }
                    >
                      {e.health === "on-track"
                        ? "On track"
                        : e.health === "blocked"
                          ? "Blocked"
                          : e.health === "done"
                            ? "Done"
                            : "At risk"}
                    </Pill>
                  </div>
                  <p className="mt-2 text-[13px] leading-relaxed text-ink-2">{e.tagline}</p>
                  <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-rule pt-3 text-xs">
                    <div>
                      <dt className="text-ink-3">Latest</dt>
                      <dd className="mt-0.5 line-clamp-2 text-ink-2">{latest?.text ?? "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-ink-3">Next</dt>
                      <dd className="mt-0.5 line-clamp-2 text-ink-2">
                        {next ? next.text : e.status}
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-4 flex items-center justify-between">
                    <span className="flex items-center gap-2 text-xs text-ink-3">
                      <Avatar person={people[e.owner]} size="xs" />
                      {people[e.owner].name}
                    </span>
                    <span className="font-mono text-[11px] text-ink-3">
                      {e.facts.length} facts · {e.timeline.length} events
                    </span>
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </PageBody>
  )
}
