"use client"

import {
  ArrowLeftIcon,
  CheckIcon,
  LockIcon,
  PauseIcon,
  RefreshCwIcon,
  Trash2Icon,
} from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Switch } from "@/components/ui/switch"
import { syncProgress, useNow } from "@/lib/demo/hooks"
import type { Connector } from "@/lib/demo/providers"
import { setConnections } from "@/lib/demo/server-actions"
import { addAudit } from "@/lib/demo/store"
import { ago, fmtDate, sinceMs } from "@/lib/demo/time"
import { cn } from "@/lib/utils"

import { LogoTile } from "../common/logos"
import { PageBody, Panel, PanelHeader, Pill } from "../common/page"
import { useAppSession } from "../shell/session-context"
import { ConnectDialog } from "./connect-dialog"
import { SlackPreview, TeamsPreview } from "./surface-preview"

const ACTIVITY: Partial<Record<Connector["id"], { at: string; text: string }[]>> = {
  slack: [
    { at: "2026-09-24T08:47", text: "Webhook · new message in #support, indexed in 3 s" },
    {
      at: "2026-09-22T16:40",
      text: "Webhook · Dana Whitfield left #board-prep → her access rebuilt in 31 s",
    },
    {
      at: "2026-09-18T14:02",
      text: "Rate limited by Slack (conversations.history) → backed off 30 s, resumed from cursor",
    },
    { at: "2026-09-03T11:20", text: "Backfill finished · 212,480 threads in 19 channels" },
  ],
  teams: [
    {
      at: "2026-09-22T09:30",
      text: "Webhook · reply in Pellam × Halcyon › Rollout, indexed in 1.8 min",
    },
    {
      at: "2026-09-15T17:02",
      text: "Meeting transcript · Pellam QBR (Sep 15) read and linked to Pellam",
    },
    {
      at: "2026-09-08T12:40",
      text: "First sync finished · 4 teams, 2 shared channels, 1,795 transcripts",
    },
    {
      at: "2026-09-08T12:02",
      text: "Shared channels mapped · 3 people from Pellam and Orbit Freight marked external",
    },
  ],
  google: [
    { at: "2026-09-24T09:04", text: "Gmail history sync · 118 mailboxes current" },
    {
      at: "2026-09-23T13:18",
      text: "Drive changes · “FY27 plan” unshared from one person → removed from their answers in 2 min",
    },
    { at: "2026-09-23T00:00", text: "Gmail push watch renewed for 118 mailboxes" },
  ],
  linear: [
    { at: "2026-09-24T08:31", text: "Webhook · ATL-224 created (by Luno, under a workspace rule)" },
    { at: "2026-09-23T14:21", text: "Webhook · ATL-212 moved to In review" },
  ],
  github: [
    {
      at: "2026-09-23T21:40",
      text: "Workflow run · settle-daily deploy failed on staging, then recovered at 22:05",
    },
    { at: "2026-09-23T15:30", text: "Webhook · PR #2226 merged" },
  ],
  notion: [{ at: "2026-09-24T09:00", text: "Poll · 12 pages changed since the last run" }],
  hubspot: [{ at: "2026-09-23T11:15", text: "Poll · Acme — FY27 renewal moved to Contract sent" }],
}

export function ConnectionDetail({ connector }: { connector: Connector }) {
  const { base, connections, workspace, user } = useAppSession()
  const router = useRouter()
  const now = useNow()
  const conn = connections[connector.id]
  const [confirm, setConfirm] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [paused, setPaused] = useState(false)
  const [pending, startTransition] = useTransition()
  const [included, setIncluded] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(connector.streams.map((s) => [s.name, s.state !== "excluded"])),
  )
  const p = conn ? syncProgress(conn.at, now) : 0
  const syncing = Boolean(conn) && now > 0 && p < 1

  const disconnect = () => {
    startTransition(async () => {
      await setConnections({ disconnect: [connector.id] })
      addAudit({
        actor: "tom",
        verb: "disconnected",
        object: connector.name,
        category: "connection",
        detail: `Purged ${connector.documents.toLocaleString("en-US")} documents, their chunks, embeddings and raw payloads`,
      })
      toast.success(`${connector.name} disconnected`, {
        description: `Purged ${connector.documents.toLocaleString("en-US")} documents and everything learned from them. Logged with counts.`,
      })
      router.push(`${base}/connections`)
      router.refresh()
    })
  }

  return (
    <PageBody wide>
      <Link
        href={`${base}/connections`}
        className="inline-flex items-center gap-1.5 text-[13px] text-ink-3 hover:text-ink"
      >
        <ArrowLeftIcon className="size-3.5" strokeWidth={2} />
        Connections
      </Link>

      <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <LogoTile id={connector.id} size="lg" />
          <div>
            <h1 className="font-serif text-[2rem] leading-tight tracking-[-0.015em]">
              {connector.name}
            </h1>
            <p className="mt-0.5 text-[13px] text-ink-3">
              {conn ? (
                <>
                  Connected by {conn.by} · {sinceMs(now ? now - conn.at : 0)} ·{" "}
                  {connector.sync === "webhooks" ? "live via webhooks" : "polled every 5 minutes"}
                </>
              ) : (
                connector.blurb
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {conn ? (
            <>
              <button
                type="button"
                onClick={() => {
                  addAudit({
                    actor: "tom",
                    verb: "synced",
                    object: connector.name,
                    category: "connection",
                  })
                  toast.success(`Syncing ${connector.name}`, {
                    description: "Checking for anything new since the last event.",
                  })
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-rule-strong bg-paper-raised px-3 text-[13px] hover:border-ink-3"
              >
                <RefreshCwIcon className="size-3.5" strokeWidth={1.75} />
                Sync now
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaused((v) => !v)
                  toast(paused ? `${connector.name} resumed` : `${connector.name} paused`, {
                    description: paused
                      ? "Catching up from the saved cursor."
                      : "Existing data stays; nothing new is read.",
                  })
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-rule-strong bg-paper-raised px-3 text-[13px] hover:border-ink-3"
              >
                <PauseIcon className="size-3.5" strokeWidth={1.75} />
                {paused ? "Resume" : "Pause"}
              </button>
              <button
                type="button"
                onClick={() => setConfirm(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-[13px] text-signal hover:bg-signal-soft"
              >
                <Trash2Icon className="size-3.5" strokeWidth={1.75} />
                Disconnect
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={connector.comingSoon}
              onClick={() => setConnecting(true)}
              className="inline-flex h-9 items-center rounded-md bg-ink px-4 text-[13px] font-medium text-paper hover:opacity-90 disabled:opacity-40"
            >
              Connect {connector.name}
            </button>
          )}
        </div>
      </div>

      {conn ? (
        <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-rule bg-rule sm:grid-cols-4">
          {[
            [
              "Status",
              paused
                ? "Paused"
                : syncing
                  ? `Reading history · ${Math.round(p * 100)}%`
                  : "Up to date",
            ],
            [
              "Read so far",
              `${Math.round(connector.documents * (syncing ? p : 1)).toLocaleString("en-US")} ${connector.short ?? connector.unit}`,
            ],
            ["Freshness (p95)", connector.lag],
            [
              "Sync",
              connector.sync === "webhooks" ? "Webhooks + hourly reconcile" : "Polling every 5 min",
            ],
          ].map(([k, v]) => (
            <div key={k} className="bg-paper-raised px-4 py-3.5">
              <dt className="text-xs text-ink-3">{k}</dt>
              <dd
                className={cn(
                  "mt-1 text-[15px] font-semibold",
                  k === "Status" && syncing && "text-signal",
                )}
              >
                {v}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          {connector.streams.length ? (
            <Panel>
              <PanelHeader
                title="What Luno reads"
                meta={`${connector.streams.filter((s) => s.state !== "never" && included[s.name]).length} included`}
              />
              <ul className="divide-y divide-rule">
                {connector.streams.map((s) => (
                  <li key={s.name} className="flex items-center gap-3 px-4 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium">{s.name}</p>
                      <p className="truncate text-xs text-ink-3">
                        {s.detail}
                        {s.note ? ` · ${s.note}` : ""}
                      </p>
                    </div>
                    <span className="hidden shrink-0 font-mono text-[11px] text-ink-3 tabular-nums sm:inline">
                      {s.count ? `${s.count.toLocaleString("en-US")} ${s.unit}` : ""}
                      {s.last ? ` · ${ago(s.last)}` : ""}
                    </span>
                    {s.state === "never" ? (
                      <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] text-ink-3">
                        <LockIcon className="size-3" strokeWidth={2} />
                        Never read
                      </span>
                    ) : (
                      <Switch
                        checked={included[s.name]}
                        aria-label={`Include ${s.name}`}
                        onCheckedChange={(v) => {
                          setIncluded((m) => ({ ...m, [s.name]: v }))
                          addAudit({
                            actor: "tom",
                            verb: v ? "included" : "excluded",
                            object: `${s.name} (${connector.name})`,
                            category: "access",
                          })
                          toast(v ? `${s.name} included` : `${s.name} excluded`, {
                            description: v
                              ? "Luno starts reading it now."
                              : "Nothing from it is fetched, and what was read is purged.",
                          })
                        }}
                      />
                    )}
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          {connector.id === "teams" ? (
            <TeamsPreview />
          ) : connector.id === "slack" ? (
            <SlackPreview />
          ) : null}
        </div>

        <div className="space-y-6">
          <Panel>
            <PanelHeader title="How permissions carry over" />
            <p className="px-4 py-3.5 text-[13px] leading-relaxed text-ink-2">
              {connector.permissions}
            </p>
            <ul className="space-y-1.5 border-t border-rule px-4 py-3.5">
              {connector.reads.map((r) => (
                <li key={r} className="flex items-start gap-2 text-[13px] text-ink-2">
                  <CheckIcon className="mt-0.5 size-3.5 shrink-0 text-ok" strokeWidth={2.5} />
                  {r}
                </li>
              ))}
            </ul>
          </Panel>

          {connector.actions?.length ? (
            <Panel>
              <PanelHeader
                title="What Luno can propose here"
                meta="always after approval or a rule"
              />
              <ul className="flex flex-wrap gap-2 px-4 py-3.5">
                {connector.actions.map((a) => (
                  <li key={a}>
                    <Pill tone="neutral">{a}</Pill>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          <Panel>
            <PanelHeader title="Scopes granted" />
            <ul className="divide-y divide-rule">
              {connector.scopes.map((s) => (
                <li key={s.label} className="px-4 py-2.5 text-[13px]">
                  {s.label}
                  {s.detail ? (
                    <span className="block font-mono text-[11px] text-ink-3">{s.detail}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </Panel>

          {conn ? (
            <Panel>
              <PanelHeader title="Recent activity" />
              <ul className="divide-y divide-rule">
                {(ACTIVITY[connector.id] ?? []).map((e) => (
                  <li
                    key={e.at + e.text}
                    className="grid grid-cols-[4.75rem_minmax(0,1fr)] gap-3 px-4 py-2.5 text-xs"
                  >
                    <span className="font-mono text-[11px] text-ink-3">
                      {fmtDate(e.at).split(", ")[1]}
                    </span>
                    <span className="text-ink-2">{e.text}</span>
                  </li>
                ))}
                <li className="grid grid-cols-[4.75rem_minmax(0,1fr)] gap-3 px-4 py-2.5 text-xs">
                  <span className="font-mono text-[11px] text-ink-3">
                    {sinceMs(now ? now - conn.at : 0)}
                  </span>
                  <span className="text-ink-2">Connected by {conn.by}</span>
                </li>
              </ul>
            </Panel>
          ) : null}
        </div>
      </div>

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect {connector.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Luno deletes everything it learned from {connector.name}:{" "}
              {connector.documents.toLocaleString("en-US")} documents, their chunks and embeddings,
              facts that only they supported, and the raw payloads. The purge is written to the
              audit log with counts.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={disconnect}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              Disconnect and purge
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ConnectDialog
        connector={connecting ? connector : null}
        workspaceName={workspace.name}
        userEmail={user.email}
        onClose={() => setConnecting(false)}
        onConnected={() => {
          addAudit({
            actor: "tom",
            verb: "connected",
            object: connector.name,
            category: "connection",
          })
          router.refresh()
        }}
      />
    </PageBody>
  )
}
