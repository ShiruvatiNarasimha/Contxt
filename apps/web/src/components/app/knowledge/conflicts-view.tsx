"use client"

import { BadgeCheckIcon, CheckIcon, MessageSquareIcon, SplitIcon } from "lucide-react"
import { toast } from "sonner"

import type { DocMeta } from "@/lib/demo/doc-meta"
import type { Conflict } from "@/lib/demo/knowledge"
import { addAudit, demoNow, setState, useStore } from "@/lib/demo/store"
import { addDays, ago, fmtDate, fmtDay } from "@/lib/demo/time"
import { cn } from "@/lib/utils"

import { AppIcon } from "../common/logos"
import { PageBody, PageHeader, Pill } from "../common/page"
import { Avatar } from "../common/person"
import { useAppSession } from "../shell/session-context"

export function ConflictsView({
  conflicts,
  docs,
}: {
  conflicts: Conflict[]
  docs: Record<string, DocMeta>
}) {
  const state = useStore((s) => s.conflicts)
  const open = conflicts.filter(
    (c) => c.status === "open" && !["resolved", "dismissed"].includes(state[c.id]?.state ?? ""),
  )
  const closed = conflicts.filter((c) => !open.includes(c))

  return (
    <PageBody>
      <PageHeader
        title="Conflicts"
        description="When sources disagree, Muse works out which is current (newer, and from whoever owns the subject), answers from it, and asks the owner of the stale one to fix it."
      />
      <p className="mt-6 font-mono text-[11px] tracking-[0.08em] text-ink-3 uppercase">
        Open · {open.length}
      </p>
      <ul className="mt-3 space-y-4">
        {open.map((c) => (
          <ConflictCard key={c.id} conflict={c} docs={docs} />
        ))}
      </ul>
      {closed.length ? (
        <>
          <p className="mt-10 font-mono text-[11px] tracking-[0.08em] text-ink-3 uppercase">
            Resolved · {closed.length}
          </p>
          <ul className="mt-3 space-y-3">
            {closed.map((c) => (
              <ConflictCard key={c.id} conflict={c} docs={docs} settled />
            ))}
          </ul>
        </>
      ) : null}
    </PageBody>
  )
}

function Side({
  label,
  side,
  doc,
  tone,
}: {
  label: string
  side: Conflict["current"]
  doc?: DocMeta
  tone: "current" | "stale"
}) {
  const { people } = useAppSession()
  return (
    <div
      className={cn(
        "rounded-md border p-3.5",
        tone === "current" ? "border-ok/35 bg-paper-raised" : "border-rule bg-paper",
      )}
    >
      <p
        className={cn(
          "font-mono text-[10px] tracking-[0.08em] uppercase",
          tone === "current" ? "text-ok" : "text-signal",
        )}
      >
        {label}
      </p>
      <p
        className={cn(
          "mt-1.5 font-serif text-[1.375rem] leading-tight",
          tone === "stale" && "text-ink-3 line-through decoration-signal/60",
        )}
      >
        {side.value}
      </p>
      {doc ? (
        <a
          href={doc.url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 flex items-center gap-1.5 text-xs text-ink-2 hover:text-ink"
        >
          <AppIcon app={doc.app} className="size-3.5" />
          <span className="truncate">{doc.title}</span>
        </a>
      ) : null}
      <p className="mt-1 flex items-center gap-1.5 font-mono text-[11px] text-ink-3">
        <Avatar person={people[side.owner]} size="xs" />
        {people[side.owner].name.split(" ")[0]} · {doc ? fmtDay(doc.date) : ""}
      </p>
      {doc ? (
        <p className="mt-2 border-l-2 border-rule-strong pl-2.5 text-xs leading-relaxed text-ink-2">
          “{doc.quote}”
        </p>
      ) : null}
    </div>
  )
}

function ConflictCard({
  conflict: c,
  docs,
  settled = false,
}: {
  conflict: Conflict
  docs: Record<string, DocMeta>
  settled?: boolean
}) {
  const { people } = useAppSession()
  const record = useStore((s) => s.conflicts[c.id])
  const verified = useStore((s) => s.verified)
  const owner = people[c.stale.owner].name.split(" ")[0]
  const asked = record?.state === "asked"
  const isVerified = c.id === "c-trial" && verified.some((v) => v.id === "v-trial")

  const set = (value: "asked" | "resolved" | "dismissed") =>
    setState((s) => ({
      ...s,
      conflicts: { ...s.conflicts, [c.id]: { state: value, at: demoNow() } },
    }))

  return (
    <li
      className={cn(
        "overflow-hidden rounded-lg border border-rule bg-paper-raised",
        settled && "opacity-75",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-4 py-3">
        <p className="flex items-center gap-2 text-[15px] font-semibold">
          <SplitIcon className="size-4 text-signal" strokeWidth={1.75} />
          {c.topic}
        </p>
        <span className="font-mono text-[11px] text-ink-3">
          {settled
            ? record
              ? `resolved ${ago(record.at)}`
              : c.resolvedAt
                ? `resolved ${fmtDate(c.resolvedAt)}`
                : "resolved"
            : `found ${ago(c.detected)}`}
        </span>
      </div>
      <div className="grid grid-cols-1 gap-3 p-4 md:grid-cols-2">
        <Side label="Current" side={c.current} doc={docs[c.current.source]} tone="current" />
        <Side label="Out of date" side={c.stale} doc={docs[c.stale.source]} tone="stale" />
      </div>
      <div className="border-t border-rule px-4 py-3 text-[13px] leading-relaxed">
        <p className="text-ink">
          <span className="font-medium">Why:</span> <span className="text-ink-2">{c.why}</span>
        </p>
        <p className="mt-1 text-ink-3">{c.impact}</p>
      </div>
      {!settled ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-rule bg-paper px-4 py-3">
          {asked ? (
            <span className="inline-flex items-center gap-1.5 text-[13px] text-ok">
              <CheckIcon className="size-3.5" strokeWidth={2.5} /> Asked {owner} {ago(record!.at)}.
              Muse re-checks when the page changes.
            </span>
          ) : (
            <button
              type="button"
              onClick={() => {
                set("asked")
                addAudit({
                  actor: "tom",
                  verb: "asked",
                  object: `${people[c.stale.owner].name} to fix “${c.topic}”`,
                  category: "knowledge",
                })
                toast.success(`Asked ${owner} to fix it`, {
                  description:
                    "A Slack DM with both sources and what changed. Nothing else is edited.",
                })
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-ink px-3 text-[13px] font-medium text-paper hover:opacity-90"
            >
              <MessageSquareIcon className="size-3.5" strokeWidth={1.75} />
              Ask {owner} to fix it
            </button>
          )}
          {c.id === "c-trial" ? (
            <button
              type="button"
              disabled={isVerified}
              onClick={() => {
                setState((s) => ({
                  ...s,
                  verified: [
                    {
                      id: "v-trial",
                      question: "How long is the free trial?",
                      answer:
                        "14 days on every plan, no card required. Support can extend a trial once, by 7 days.",
                      sources: ["notion-pricing-trials"],
                      owner: "tom",
                      verified: demoNow().slice(0, 10),
                      expires: addDays(demoNow().slice(0, 10), 90),
                    },
                    ...s.verified.filter((v) => v.id !== "v-trial"),
                  ],
                }))
                addAudit({
                  actor: "tom",
                  verb: "verified",
                  object: "answer “How long is the free trial?”",
                  category: "knowledge",
                  detail: "Re-check due in 90 days",
                })
                toast.success("Verified: 14 days", {
                  description:
                    "Everyone who asks now gets this answer instantly, with your name on it.",
                })
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-rule-strong px-3 text-[13px] hover:border-ink-3 disabled:border-ok/40 disabled:text-ok"
            >
              <BadgeCheckIcon className="size-3.5" strokeWidth={1.75} />
              {isVerified ? "Verified: 14 days" : "Verify the answer"}
            </button>
          ) : null}
          <span className="ml-auto flex gap-1">
            <button
              type="button"
              onClick={() => set("resolved")}
              className="h-8 rounded-md px-2.5 text-[13px] text-ink-2 hover:bg-paper-sunken hover:text-ink"
            >
              Mark fixed
            </button>
            <button
              type="button"
              onClick={() => set("dismissed")}
              className="h-8 rounded-md px-2.5 text-[13px] text-ink-3 hover:bg-paper-sunken hover:text-ink"
            >
              Both are right
            </button>
          </span>
        </div>
      ) : (
        <div className="border-t border-rule bg-paper px-4 py-2.5">
          <Pill tone="ok">{record?.state === "dismissed" ? "Both valid" : "Fixed"}</Pill>
        </div>
      )}
    </li>
  )
}
