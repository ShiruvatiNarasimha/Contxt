"use client"

import {
  BanIcon,
  CheckIcon,
  ChevronRightIcon,
  CircleDashedIcon,
  ExternalLinkIcon,
  FlagIcon,
  PencilIcon,
  ShieldAlertIcon,
  XIcon,
} from "lucide-react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"

import {
  approve,
  effectiveVerdict,
  reject,
  useLiveActions,
  type LiveAction,
} from "@/lib/demo/actions-client"
import { DONE_TEXT, MODE_LABEL, modeFor } from "@/lib/demo/actions"
import { auditEvents } from "@/lib/demo/audit"
import type { DocMeta } from "@/lib/demo/doc-meta"
import { appName } from "@/lib/demo/providers"
import { addAudit, useStore } from "@/lib/demo/store"
import { ago, fmtDateTime } from "@/lib/demo/time"
import { cn } from "@/lib/utils"

import { AppIcon } from "../common/logos"
import { PageBody, PageHeader, Pill } from "../common/page"
import { Avatar } from "../common/person"
import { useAppSession } from "../shell/session-context"

type Filter = "needs-you" | "team" | "done" | "blocked" | "all"

const FILTERS: { key: Filter; label: string }[] = [
  { key: "needs-you", label: "Needs you" },
  { key: "team", label: "Waiting on others" },
  { key: "done", label: "Done" },
  { key: "blocked", label: "Blocked" },
  { key: "all", label: "All" },
]

function matches(a: LiveAction, f: Filter) {
  switch (f) {
    case "needs-you":
      return a.approver === "tom" && (a.status === "proposed" || a.status === "executing")
    case "team":
      return a.approver !== "tom" && a.status === "proposed"
    case "done":
      return a.status === "succeeded" || a.status === "rejected" || a.status === "expired"
    case "blocked":
      return a.status === "blocked"
    case "all":
      return true
  }
}

export function ActionsView({ docs }: { docs: Record<string, DocMeta> }) {
  const { base } = useAppSession()
  const actions = useLiveActions()
  const params = useSearchParams()
  const router = useRouter()
  const [filter, setFilter] = useState<Filter>("needs-you")
  const list = actions.filter((a) => matches(a, filter))
  const openId = params.get("open")
  const selected = actions.find((a) => a.id === openId) ?? list[0] ?? null

  return (
    <PageBody wide>
      <PageHeader
        title="Actions"
        description="Luno proposes. A person, or a rule your workspace set, says yes. A separate executor runs it exactly once and writes it to the audit log."
        actions={
          <Link
            href={`${base}/settings/policies`}
            className="inline-flex h-9 items-center rounded-md border border-rule-strong bg-paper-raised px-3 text-[13px] hover:border-ink-3"
          >
            Action policies
          </Link>
        }
      />

      <div className="mt-6 flex flex-wrap gap-1 border-b border-rule">
        {FILTERS.map((f) => {
          const count = actions.filter((a) => matches(a, f.key)).length
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => {
                setFilter(f.key)
                router.replace(`${base}/actions`)
              }}
              className={cn(
                "relative -mb-px inline-flex h-10 items-center gap-1.5 px-3 text-[13px] transition-colors",
                filter === f.key
                  ? "text-ink after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:bg-signal"
                  : "text-ink-3 hover:text-ink",
              )}
            >
              {f.label}
              <span className="font-mono text-[10px] text-ink-3 tabular-nums">{count}</span>
            </button>
          )
        })}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <ul className="space-y-2">
          {list.length === 0 ? (
            <li className="rounded-lg border border-dashed border-rule-strong px-4 py-10 text-center text-[13px] text-ink-3">
              Nothing here.
            </li>
          ) : (
            list.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => router.replace(`${base}/actions?open=${a.id}`)}
                  className={cn(
                    "flex w-full items-start gap-3 rounded-lg border bg-paper-raised px-4 py-3 text-left transition-colors",
                    selected?.id === a.id
                      ? "border-ink-3 shadow-[inset_0_0_0_1px_var(--ink-3)]"
                      : "border-rule hover:border-rule-strong",
                  )}
                >
                  <span className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md border border-rule bg-paper">
                    <AppIcon app={a.app} className="size-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium">{a.title}</span>
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-ink-3">
                      {a.target} · {ago(a.decidedAt ?? a.created)}
                    </span>
                  </span>
                  <StatusPill action={a} />
                </button>
              </li>
            ))
          )}
        </ul>

        {selected ? <Detail key={selected.id} action={selected} docs={docs} /> : null}
      </div>
    </PageBody>
  )
}

function StatusPill({ action }: { action: LiveAction }) {
  switch (action.status) {
    case "proposed":
      return (
        <Pill tone={action.approver === "tom" ? "signal" : "neutral"}>
          {action.approver === "tom" ? "Needs you" : "Waiting"}
        </Pill>
      )
    case "executing":
    case "approved":
      return <Pill tone="neutral">Running</Pill>
    case "succeeded":
      return <Pill tone="ok">{action.decidedBy === "rule" ? "Done by rule" : "Done"}</Pill>
    case "rejected":
      return <Pill tone="muted">Dismissed</Pill>
    case "blocked":
      return <Pill tone="signal">Blocked</Pill>
    case "expired":
      return <Pill tone="muted">Expired</Pill>
  }
}

type StepState = "done" | "active" | "waiting" | "skipped" | "stopped" | "pending"

function pipeline(a: LiveAction): { key: string; title: string; state: StepState; note: string }[] {
  const byRule = a.decidedBy === "rule"
  const s = a.status
  return [
    {
      key: "propose",
      title: "Propose",
      state: s === "blocked" ? "stopped" : "done",
      note: `Luno drafted it from ${a.via.charAt(0).toLowerCase()}${a.via.slice(1)}`,
    },
    {
      key: "rules",
      title: "Rules",
      state: s === "blocked" ? "stopped" : "done",
      note:
        s === "blocked"
          ? "Stopped by a hard rule"
          : byRule
            ? "A workspace rule approved it"
            : a.external
              ? "Reaches outside the company: a person must approve"
              : "The workspace rule says ask first",
    },
    {
      key: "approve",
      title: "Approval",
      state:
        s === "blocked" || byRule || s === "expired"
          ? "skipped"
          : s === "proposed"
            ? "waiting"
            : s === "rejected"
              ? "stopped"
              : "done",
      note:
        s === "proposed"
          ? `Waiting for ${a.approver === "tom" ? "you" : "the requester"}`
          : s === "rejected"
            ? "Dismissed. Nothing ran."
            : s === "expired"
              ? "Nobody approved it within 72 hours"
              : byRule
                ? "Not needed"
                : s === "blocked"
                  ? "Never asked"
                  : `Approved ${a.decidedAt ? fmtDateTime(a.decidedAt) : ""}`,
    },
    {
      key: "execute",
      title: "Executor",
      state:
        s === "succeeded"
          ? "done"
          : s === "executing" || s === "approved"
            ? "active"
            : s === "proposed"
              ? "pending"
              : "skipped",
      note:
        s === "succeeded"
          ? `Ran once with key ${a.key}`
          : s === "executing"
            ? "Running with the idempotency key"
            : "Holds the only write credentials",
    },
    {
      key: "audit",
      title: "Audit log",
      state: s === "proposed" || s === "executing" ? "pending" : "done",
      note: s === "proposed" ? "Written when it settles" : "Logged with who said yes",
    },
  ]
}

function Detail({ action: a, docs }: { action: LiveAction; docs: Record<string, DocMeta> }) {
  const { people } = useAppSession()
  const policies = useStore((s) => s.policies)
  const sessionAudit = useStore((s) => s.audit)
  const [editing, setEditing] = useState(false)
  // Sources the viewer can’t open stay closed here too: an admin sees that something was
  // blocked and why, not what someone else’s email said.
  const hidden = a.sources.some((id) => !docs[id])
  const owner = people[a.approver]?.name.split(" ")[0] ?? "its owner"
  const [body, setBody] = useState(
    hidden
      ? `Only ${owner} can see what this said: it’s in ${owner}’s mailbox. Admins see that something was blocked, and why.`
      : a.preview.body,
  )
  const verdict = effectiveVerdict(a, policies)
  const mine = a.approver === "tom" && a.status === "proposed"
  const steps = pipeline(a)
  const requester = people[a.requestedBy]
  const trail = [
    ...sessionAudit.filter(
      (e) => e.detail?.includes(a.key) || e.object.toLowerCase().includes(a.target.toLowerCase()),
    ),
    ...auditEvents.filter(
      (e) => e.detail?.includes(a.key) || (a.status === "blocked" && e.verb === "blocked"),
    ),
  ]

  return (
    <section className="h-fit overflow-hidden rounded-lg border border-rule bg-paper-raised lg:sticky lg:top-16">
      <div className="flex items-start justify-between gap-3 border-b border-rule px-5 py-4">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-mono text-[11px] text-ink-3">
            <AppIcon app={a.app} className="size-3.5" />
            {appName[a.app]} ·{" "}
            {modeFor(a.kind, policies) === "auto_internal"
              ? "Automatic inside Halcyon"
              : MODE_LABEL[modeFor(a.kind, policies)]}
          </p>
          <h2 className="mt-1.5 font-serif text-[1.5rem] leading-tight tracking-[-0.01em]">
            {a.title}
          </h2>
          <p className="mt-1 text-[13px] text-ink-3">
            {a.target} · proposed {ago(a.created)}
          </p>
        </div>
        <StatusPill action={a} />
      </div>

      {a.status === "blocked" ? (
        <div className="flex gap-3 border-b border-rule bg-signal-soft/50 px-5 py-4">
          <ShieldAlertIcon className="mt-0.5 size-4 shrink-0 text-signal" strokeWidth={1.75} />
          <div className="text-[13px] leading-relaxed">
            <p className="font-medium text-ink">Blocked before it could run</p>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-ink-2">
              {verdict.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      <div className="px-5 py-4">
        <p className="font-mono text-[11px] tracking-[0.06em] text-ink-3 uppercase">Preview</p>
        <div className="mt-2 rounded-md border border-rule bg-paper">
          {!hidden && (a.preview.to || a.preview.subject || a.preview.channel) ? (
            <div className="space-y-0.5 border-b border-rule px-3.5 py-2 font-mono text-[11px] text-ink-3">
              {a.preview.to ? <p>To: {a.preview.to}</p> : null}
              {a.preview.subject ? <p>Subject: {a.preview.subject}</p> : null}
              {a.preview.channel ? <p>In: {a.preview.channel}</p> : null}
            </div>
          ) : null}
          {editing ? (
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={5}
              className="w-full resize-none bg-transparent px-3.5 py-3 text-[13px] leading-relaxed outline-none"
            />
          ) : (
            <p
              className={cn(
                "px-3.5 py-3 text-[13px] leading-relaxed",
                a.status === "blocked" ? "text-ink-3 italic" : "text-ink-2",
              )}
            >
              {a.status === "blocked" && !hidden ? `“${body}”` : body}
            </p>
          )}
          {a.preview.fields ? (
            <dl className="grid grid-cols-2 gap-2 border-t border-rule px-3.5 py-2.5 text-xs">
              {a.preview.fields.map((f) => (
                <div key={f.label}>
                  <dt className="text-ink-3">{f.label}</dt>
                  <dd className="text-ink-2">{f.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>

        {mine ? (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEditing(false)
                approve(a.id)
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-ink px-4 text-[13px] font-medium text-paper hover:opacity-90"
            >
              <CheckIcon className="size-3.5" strokeWidth={2.5} />
              Approve{a.external ? " and send" : ""}
            </button>
            <button
              type="button"
              onClick={() => setEditing((e) => !e)}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-rule-strong px-3 text-[13px] hover:border-ink-3"
            >
              <PencilIcon className="size-3" strokeWidth={2} />
              {editing ? "Done editing" : "Edit"}
            </button>
            <button
              type="button"
              onClick={() => reject(a.id)}
              className="inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-[13px] text-ink-3 hover:bg-paper-sunken hover:text-ink"
            >
              <XIcon className="size-3.5" />
              Dismiss
            </button>
            <span className="text-xs text-ink-3">{verdict.reasons[0]}</span>
          </div>
        ) : a.status === "blocked" ? (
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                addAudit({
                  actor: "tom",
                  verb: "reported",
                  object: "email from “Acme Accounts” as phishing",
                  category: "security",
                })
                toast.success("Reported as phishing", {
                  description:
                    "Security was notified and the sender is quarantined for every mailbox.",
                })
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-rule-strong px-3 text-[13px] hover:border-ink-3"
            >
              <FlagIcon className="size-3.5" strokeWidth={1.75} />
              Report as phishing
            </button>
          </div>
        ) : a.status === "succeeded" ? (
          <p className="mt-4 flex items-center gap-1.5 text-[13px] text-ok">
            <CheckIcon className="size-3.5" strokeWidth={2.5} />
            {a.result ?? DONE_TEXT[a.kind]}
          </p>
        ) : null}
      </div>

      <div className="border-t border-rule px-5 py-4">
        <p className="font-mono text-[11px] tracking-[0.06em] text-ink-3 uppercase">What happens</p>
        <ol className="mt-3 space-y-0">
          {steps.map((s, i) => (
            <li key={s.key} className="relative flex gap-3 pb-4 last:pb-0">
              {i < steps.length - 1 ? (
                <span aria-hidden className="absolute top-5 bottom-0 left-[9px] w-px bg-rule" />
              ) : null}
              <Mark state={s.state} />
              <div className="min-w-0 pt-px">
                <p
                  className={cn(
                    "text-[13px] font-medium",
                    s.state === "pending" || s.state === "skipped" ? "text-ink-3" : "text-ink",
                  )}
                >
                  {s.title}
                </p>
                <p className="text-xs text-ink-3">{s.note}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>

      <div className="grid grid-cols-1 gap-5 border-t border-rule px-5 py-4 sm:grid-cols-2">
        <div>
          <p className="font-mono text-[11px] tracking-[0.06em] text-ink-3 uppercase">
            Requested by
          </p>
          <p className="mt-2 flex items-center gap-2 text-[13px]">
            <Avatar person={requester} size="sm" />
            {a.requestedBy === "spoof" ? (
              <span className="text-signal">{requester.name} (unverified)</span>
            ) : (
              requester.name
            )}
          </p>
          <p className="mt-1 text-xs text-ink-3">{a.via}</p>
        </div>
        <div>
          <p className="font-mono text-[11px] tracking-[0.06em] text-ink-3 uppercase">Based on</p>
          <ul className="mt-2 space-y-1.5">
            {a.sources.map((id) => {
              const d = docs[id]
              return d ? (
                <li key={id}>
                  <a
                    href={d.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 text-xs text-ink-2 hover:text-ink"
                  >
                    <AppIcon app={d.app} className="size-3" />
                    <span className="truncate">{d.title}</span>
                    <ExternalLinkIcon className="size-3 shrink-0 text-ink-3" />
                  </a>
                </li>
              ) : null
            })}
          </ul>
        </div>
      </div>

      {trail.length ? (
        <div className="border-t border-rule px-5 py-4">
          <p className="font-mono text-[11px] tracking-[0.06em] text-ink-3 uppercase">
            Audit trail
          </p>
          <ul className="mt-2 space-y-1">
            {trail.slice(0, 5).map((e) => (
              <li
                key={e.id}
                className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2 font-mono text-[11px]"
              >
                <span className="text-ink-3 tabular-nums">
                  {fmtDateTime(e.at).split(", ").slice(1).join(", ")}
                </span>
                <span className="truncate text-ink-2">
                  {e.actor === "luno"
                    ? "Luno"
                    : e.actor === "rule"
                      ? "Rule"
                      : (people[e.actor]?.name ?? e.actor)}{" "}
                  {e.verb} {e.object}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  )
}

function Mark({ state }: { state: StepState }) {
  return (
    <span
      className={cn(
        "relative z-10 inline-flex size-[19px] shrink-0 items-center justify-center rounded-full border",
        state === "done" && "border-ink bg-ink text-paper",
        state === "active" && "border-signal bg-paper-raised",
        state === "waiting" && "border-signal bg-signal-soft text-signal",
        state === "stopped" && "border-signal bg-signal text-paper-raised",
        (state === "pending" || state === "skipped") && "border-rule-strong bg-paper text-ink-3",
      )}
    >
      {state === "done" ? (
        <CheckIcon className="size-3" strokeWidth={3} />
      ) : state === "active" ? (
        <span className="live-dot size-1.5 rounded-full bg-signal text-signal" />
      ) : state === "waiting" ? (
        <CircleDashedIcon className="size-3" strokeWidth={2.5} />
      ) : state === "stopped" ? (
        <BanIcon className="size-3" strokeWidth={2.5} />
      ) : state === "skipped" ? (
        <ChevronRightIcon className="size-3" strokeWidth={2} />
      ) : null}
    </span>
  )
}
