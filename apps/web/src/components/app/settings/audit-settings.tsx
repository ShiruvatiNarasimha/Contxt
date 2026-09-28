"use client"

import { DownloadIcon, SearchIcon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

import { auditEvents, type AuditCategory } from "@/lib/demo/audit"
import { addAudit, useStore } from "@/lib/demo/store"
import { fmtDateTime } from "@/lib/demo/time"
import { cn } from "@/lib/utils"

import { useAppSession } from "../shell/session-context"
import { SettingsHeader } from "./section"

const CATEGORIES: (AuditCategory | "all")[] = [
  "all",
  "action",
  "access",
  "connection",
  "policy",
  "knowledge",
  "security",
  "admin",
]

export function AuditSettings() {
  const { people } = useAppSession()
  const session = useStore((s) => s.audit)
  const [category, setCategory] = useState<AuditCategory | "all">("all")
  const [query, setQuery] = useState("")
  const events = [...session, ...auditEvents]
  const actor = (a: string) =>
    a === "luno"
      ? "Luno"
      : a === "rule"
        ? "A workspace rule"
        : (people[a as keyof typeof people]?.name ?? a)
  const list = events.filter(
    (e) =>
      (category === "all" || e.category === category) &&
      (!query ||
        `${actor(e.actor)} ${e.verb} ${e.object} ${e.detail ?? ""}`
          .toLowerCase()
          .includes(query.toLowerCase())),
  )

  const exportCsv = () => {
    const rows = [
      ["time", "actor", "action", "object", "category", "detail", "ip"],
      ...list.map((e) => [
        e.at,
        actor(e.actor),
        e.verb,
        e.object,
        e.category,
        e.detail ?? "",
        e.ip ?? "",
      ]),
    ]
    const csv = rows
      .map((r) => r.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(","))
      .join("\n")
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }))
    const a = document.createElement("a")
    a.href = url
    a.download = "luno-audit-log.csv"
    a.click()
    URL.revokeObjectURL(url)
    addAudit({
      actor: "tom",
      verb: "exported",
      object: `audit log (${list.length} events)`,
      category: "admin",
    })
    toast.success("Exported the audit log", {
      description: `${list.length} events as CSV. The export itself is logged.`,
    })
  }

  return (
    <div>
      <SettingsHeader
        title="Audit log"
        description="Append-only. Who did what, when, to what — ids and counts, never message bodies."
        actions={
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-rule-strong bg-paper-raised px-3 text-[13px] hover:border-ink-3"
          >
            <DownloadIcon className="size-3.5" strokeWidth={1.75} />
            Export CSV
          </button>
        }
      />
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex h-9 flex-1 items-center gap-2 rounded-md border border-rule-strong bg-paper-raised px-3 focus-within:border-ink-3">
          <SearchIcon className="size-3.5 text-ink-3" strokeWidth={2} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter events"
            aria-label="Filter events"
            className="min-w-0 flex-1 bg-transparent text-[13px] outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={cn(
                "h-8 rounded-full border px-2.5 text-xs capitalize transition-colors",
                category === c
                  ? "border-ink bg-ink text-paper"
                  : "border-rule-strong bg-paper-raised text-ink-2 hover:border-ink-3",
              )}
            >
              {c}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-4 overflow-x-auto rounded-lg border border-rule bg-paper-raised">
        <table className="w-full min-w-[640px] text-[13px]">
          <thead>
            <tr className="border-b border-rule text-left text-xs text-ink-3">
              <th className="w-44 px-4 py-2.5 font-medium">When</th>
              <th className="px-4 py-2.5 font-medium">Event</th>
              <th className="w-28 px-4 py-2.5 font-medium">Type</th>
            </tr>
          </thead>
          <tbody>
            {list.map((e) => (
              <tr key={e.id} className="border-b border-rule align-top last:border-b-0">
                <td className="px-4 py-2.5 font-mono text-[11px] text-ink-3 tabular-nums">
                  {fmtDateTime(e.at)}
                </td>
                <td className="px-4 py-2.5">
                  <p>
                    <span className="font-medium">{actor(e.actor)}</span> {e.verb} {e.object}
                  </p>
                  {e.detail || e.ip ? (
                    <p className="mt-0.5 font-mono text-[11px] text-ink-3">
                      {e.detail}
                      {e.detail && e.ip ? " · " : ""}
                      {e.ip ? `from ${e.ip}` : ""}
                    </p>
                  ) : null}
                </td>
                <td className="px-4 py-2.5">
                  <span className="font-mono text-[10px] tracking-[0.06em] text-ink-3 uppercase">
                    {e.category}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
