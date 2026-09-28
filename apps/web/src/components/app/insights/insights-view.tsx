"use client"

import { CheckIcon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

import type { DocMeta } from "@/lib/demo/doc-meta"
import {
  adoption,
  gaps,
  lastDays,
  mostCited,
  spend,
  SURFACES,
  summarize,
  topics,
  MINUTES_SAVED_PER_ANSWER,
  type Range,
} from "@/lib/demo/insights"
import { addAudit } from "@/lib/demo/store"
import { cn } from "@/lib/utils"

import { AreaLine, BarList, Meter, StackedColumns, StatTile, type Series } from "../charts/charts"
import { AppIcon } from "../common/logos"
import { PageBody, PageHeader, Panel, PanelHeader } from "../common/page"
import { Avatar } from "../common/person"
import { useAppSession } from "../shell/session-context"

const SERIES: Series[] = SURFACES.map((s, i) => ({
  key: s.key,
  label: s.label,
  color: `var(--viz-${i + 1})`,
}))

export function InsightsView({ docs }: { docs: Record<string, DocMeta> }) {
  const { people, workspace } = useAppSession()
  const [range, setRange] = useState<Range>(30)
  const [assigned, setAssigned] = useState<string[]>([])
  const s = summarize(range)
  const rows = lastDays(range)
  const pct = (n: number) => `${Math.round(n * 100)}%`

  return (
    <PageBody wide>
      <PageHeader
        title="Insights"
        description={`How ${workspace.name} uses Luno, how good the answers are, and where knowledge is missing. Aggregates only: no one’s questions are shown to anyone else.`}
        actions={
          <div
            className="inline-flex rounded-md border border-rule-strong bg-paper-raised p-0.5"
            role="group"
            aria-label="Date range"
          >
            {([7, 30, 90] as Range[]).map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={range === r}
                onClick={() => setRange(r)}
                className={cn(
                  "h-8 rounded-[5px] px-3 text-[13px] tabular-nums transition-colors",
                  range === r ? "bg-ink text-paper" : "text-ink-2 hover:text-ink",
                )}
              >
                {r} days
              </button>
            ))}
          </div>
        }
      />

      <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-rule bg-rule md:grid-cols-3 xl:grid-cols-6">
        <StatTile
          label="Questions answered"
          value={s.questions.toLocaleString("en-US")}
          delta={s.delta}
          note={`vs previous ${range} days`}
        />
        <StatTile label="People asking" value={`${s.askers}`} note="of 124" />
        <StatTile
          label="Median time to answer"
          value={`${s.medianSeconds} s`}
          note="first token in 1.3 s"
        />
        <StatTile
          label="Claims with a citation"
          value={`${(s.citationCoverage * 100).toFixed(1)}%`}
          note="target 95%"
        />
        <StatTile
          label="Honest “couldn’t find it”"
          value={pct(s.abstainRate)}
          note="nothing the asker could open"
        />
        <StatTile
          label="Hours saved, estimated"
          value={s.hoursSaved.toLocaleString("en-US")}
          note={`${MINUTES_SAVED_PER_ANSWER} min per answer`}
        />
      </div>

      <Panel className="mt-6">
        <PanelHeader
          title="Questions answered, by where they were asked"
          meta={`last ${range} days`}
        />
        <div className="px-4 pt-3 pb-4">
          <StackedColumns
            data={rows}
            series={SERIES}
            height={240}
            label={`Questions answered per day by surface, last ${range} days`}
          />
        </div>
      </Panel>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Panel>
          <PanelHeader title="Answers rated helpful" meta="share of rated answers" />
          <div className="px-4 pt-2 pb-4">
            <AreaLine
              data={rows.map((d) => ({ date: d.date, value: d.helpful }))}
              domain={[0.8, 1]}
              format={(n) => `${Math.round(n * 100)}%`}
              label={`Share of rated answers marked helpful, last ${range} days`}
            />
          </div>
        </Panel>
        <Panel>
          <PanelHeader title="What people ask about" meta="by topic" />
          <div className="px-4 py-4">
            <BarList
              items={topics.map((t) => ({
                label: t.label,
                value: Math.round((t.count * range) / 30),
              }))}
            />
          </div>
        </Panel>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Panel>
          <PanelHeader title="Knowledge gaps" meta="asked, but nothing covered it" />
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-rule text-left text-xs text-ink-3">
                <th className="px-4 py-2 font-medium">Question</th>
                <th className="px-2 py-2 text-right font-medium">Asked</th>
                <th className="hidden px-4 py-2 font-medium md:table-cell">Who could write it</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {gaps.map((g) => (
                <tr key={g.question} className="border-b border-rule last:border-b-0">
                  <td className="px-4 py-2.5">
                    <p>{g.question}</p>
                    <p className="text-xs text-ink-3">{g.where}</p>
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums">
                    {g.asked}×
                  </td>
                  <td className="hidden px-4 py-2.5 md:table-cell">
                    <span className="inline-flex items-center gap-1.5 text-xs text-ink-2">
                      <Avatar person={people[g.owner]} size="xs" />
                      {people[g.owner].name}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {assigned.includes(g.question) ? (
                      <span className="inline-flex items-center gap-1 text-xs text-ok">
                        <CheckIcon className="size-3" strokeWidth={2.5} /> Asked
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setAssigned((a) => [...a, g.question])
                          addAudit({
                            actor: "tom",
                            verb: "asked",
                            object: `${people[g.owner].name} to document “${g.question}”`,
                            category: "knowledge",
                          })
                          toast.success(
                            `Asked ${people[g.owner].name.split(" ")[0]} to write it up`,
                            {
                              description: `${g.asked} people asked this. Luno will use the doc as soon as it exists.`,
                            },
                          )
                        }}
                        className="h-7 rounded-md border border-rule-strong px-2.5 text-xs hover:border-ink-3"
                      >
                        Ask to write it
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <Panel>
          <PanelHeader title="Teams using Luno" meta="asked at least once this week" />
          <div className="px-4 py-4">
            <BarList
              items={adoption.map((a) => ({
                label: a.team,
                value: a.active / a.members,
                detail: `${a.active} of ${a.members}`,
              }))}
              format={pct}
              max={1}
            />
          </div>
        </Panel>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Panel>
          <PanelHeader title="Most cited sources" meta={`last ${range} days`} />
          <ul className="divide-y divide-rule">
            {mostCited.map((m) =>
              docs[m.doc] ? (
                <li key={m.doc} className="flex items-center gap-3 px-4 py-2.5 text-[13px]">
                  <AppIcon app={docs[m.doc].app} className="size-3.5 shrink-0" />
                  <a
                    href={docs[m.doc].url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-w-0 flex-1 truncate hover:underline"
                  >
                    {docs[m.doc].title}
                  </a>
                  <span className="shrink-0 font-mono text-xs text-ink-3 tabular-nums">
                    {Math.round((m.cited * range) / 30)} citations
                  </span>
                </li>
              ) : null,
            )}
          </ul>
        </Panel>
        <Panel>
          <PanelHeader title="Model and embedding spend" meta="this month" />
          <div className="space-y-4 px-4 py-4">
            <div>
              <div className="flex items-baseline justify-between text-[13px]">
                <span className="text-2xl font-semibold tracking-[-0.02em]">
                  ${spend.used.toLocaleString("en-US")}
                </span>
                <span className="text-xs text-ink-3">
                  of a ${spend.budget.toLocaleString("en-US")} budget
                </span>
              </div>
              <div className="mt-2">
                <Meter value={spend.used} max={spend.budget} label="Share of monthly budget used" />
              </div>
            </div>
            <BarList
              items={spend.byRoute.map((r) => ({ label: r.label, value: r.share }))}
              format={pct}
              max={1}
            />
            <p className="border-t border-rule pt-3 text-xs leading-relaxed text-ink-3">
              ${spend.perAnswer.toFixed(3)} per answer · {pct(spend.cacheHit)} of prompt tokens
              served from cache. If a budget runs out, extraction pauses and answers fall back to
              top sources; nothing fails.
            </p>
          </div>
        </Panel>
      </div>
    </PageBody>
  )
}
