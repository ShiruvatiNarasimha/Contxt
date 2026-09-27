"use client"

import { EyeIcon, LockIcon } from "lucide-react"
import Link from "next/link"
import { useState } from "react"

import type { PersonId } from "@/lib/demo/people"
import type { AppId } from "@/lib/demo/providers"
import { appName } from "@/lib/demo/providers"
import { cn } from "@/lib/utils"

import { Meter } from "../charts/charts"
import { AppIcon } from "../common/logos"
import { Pill } from "../common/page"
import { Avatar } from "../common/person"
import { useAppSession } from "../shell/session-context"
import { SettingsHeader } from "./section"

export type Lens = {
  groups: { label: string; source: string; kind: string }[]
  share: number
  openCount: number
  byApp: { app: AppId; open: number; total: number }[]
  hidden: { title: string; app: AppId; audience: string }[]
}

const QUESTIONS: Partial<Record<PersonId, string>> = {
  sam: "What’s the salary band for senior engineers?",
  marcus: "Prep me for the Acme renewal call",
  priya: "Why did Atlas slip to Oct 14?",
}

export function AccessSettings({
  lens,
  total,
}: {
  lens: Partial<Record<PersonId, Lens>>
  total: number
}) {
  const { people, base } = useAppSession()
  const ids = Object.keys(lens) as PersonId[]
  const [who, setWho] = useState<PersonId>("sam")
  const l = lens[who]!
  const p = people[who]

  return (
    <div>
      <SettingsHeader
        title="Access"
        description="Muse never decides who can see what. It copies each tool’s permissions and checks them inside every search. Pick someone to see exactly what that means for them."
      />
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <ul className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
          {ids.map((id) => (
            <li key={id} className="shrink-0">
              <button
                type="button"
                onClick={() => setWho(id)}
                aria-pressed={who === id}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors",
                  who === id
                    ? "bg-paper-raised shadow-[inset_0_0_0_1px_var(--rule-strong)]"
                    : "hover:bg-paper-sunken",
                )}
              >
                <Avatar person={people[id]} size="sm" />
                <span className="min-w-0">
                  <span className="block truncate text-[13px]">{people[id].name}</span>
                  <span className="block truncate text-[11px] text-ink-3">{people[id].role}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>

        <div className="min-w-0 space-y-5">
          <div className="rounded-lg border border-rule bg-paper-raised p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Avatar person={p} size="lg" />
                <div>
                  <p className="text-[15px] font-semibold">{p.name}</p>
                  <p className="text-xs text-ink-3">
                    {p.role} · {p.team}
                  </p>
                </div>
              </div>
              {QUESTIONS[who] ? (
                <Link
                  href={`${base}/ask?q=${encodeURIComponent(QUESTIONS[who]!)}&as=${who}`}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-rule-strong px-3 text-xs hover:border-ink-3"
                >
                  <EyeIcon className="size-3.5" strokeWidth={1.75} />
                  Preview Muse as {p.name.split(" ")[0]}
                </Link>
              ) : null}
            </div>
            <div className="mt-5">
              <div className="flex items-baseline justify-between text-[13px]">
                <span>
                  Can open{" "}
                  <strong className="font-semibold">{l.openCount.toLocaleString("en-US")}</strong>{" "}
                  of {total.toLocaleString("en-US")} documents
                </span>
                <span className="font-mono text-xs text-ink-3">{Math.round(l.share * 100)}%</span>
              </div>
              <div className="mt-2">
                <Meter value={l.share} max={1} label={`Share of the index ${p.name} can open`} />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
            <div className="rounded-lg border border-rule bg-paper-raised">
              <p className="border-b border-rule px-4 py-2.5 text-[13px] font-semibold">
                Groups and channels
              </p>
              <ul className="divide-y divide-rule">
                {l.groups.map((g) => (
                  <li
                    key={g.label}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]"
                  >
                    <span className="min-w-0">
                      <span className="block truncate">{g.label}</span>
                      <span className="block truncate text-xs text-ink-3">{g.source}</span>
                    </span>
                    <Pill tone={g.kind === "shared" ? "signal" : "muted"}>
                      {g.kind === "shared" ? "External" : g.kind}
                    </Pill>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-lg border border-rule bg-paper-raised">
              <p className="border-b border-rule px-4 py-2.5 text-[13px] font-semibold">
                By tool, in the demo index
              </p>
              <ul className="divide-y divide-rule">
                {l.byApp.map((a) => (
                  <li
                    key={a.app}
                    className="grid grid-cols-[minmax(0,1fr)_5rem_3rem] items-center gap-3 px-4 py-2 text-[13px]"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <AppIcon app={a.app} className="size-3.5 shrink-0" />
                      <span className="truncate">{appName[a.app]}</span>
                    </span>
                    <span className="h-1.5 overflow-hidden rounded-full bg-rule">
                      <span
                        className="block h-full rounded-full bg-ink"
                        style={{ width: `${(a.open / a.total) * 100}%` }}
                      />
                    </span>
                    <span className="text-right font-mono text-[11px] text-ink-3 tabular-nums">
                      {a.open}/{a.total}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {l.hidden.length ? (
            <div className="rounded-lg border border-signal/25 bg-paper-raised">
              <p className="flex items-center gap-2 border-b border-rule px-4 py-2.5 text-[13px] font-semibold">
                <LockIcon className="size-3.5 text-signal" strokeWidth={2} />
                You can open these; {p.name.split(" ")[0]} can’t
              </p>
              <ul className="divide-y divide-rule">
                {l.hidden.slice(0, 8).map((h) => (
                  <li key={h.title} className="flex items-center gap-2.5 px-4 py-2 text-[13px]">
                    <AppIcon app={h.app} className="size-3.5 shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{h.title}</span>
                    <span className="shrink-0 truncate text-xs text-ink-3">{h.audience}</span>
                  </li>
                ))}
              </ul>
              <p className="border-t border-rule px-4 py-2.5 text-xs text-ink-3">
                Muse never uses these in {p.name.split(" ")[0]}’s answers, and never mentions that
                they exist.
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
