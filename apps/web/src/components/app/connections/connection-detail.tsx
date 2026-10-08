"use client"

import {
  ArrowLeftIcon,
  CheckIcon,
  LockIcon,
  PauseIcon,
  PlayIcon,
  RefreshCwIcon,
  Trash2Icon,
} from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Suspense, useOptimistic, useState, useTransition } from "react"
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
import { disconnectTool, setPaused, setStreamExcluded, syncTool } from "@/lib/connections/actions"
import { count, stateLabel, stateOf } from "@/lib/connections/status"
import type { Connector } from "@/lib/demo/providers"
import { cn } from "@/lib/utils"

import { LogoTile } from "../common/logos"
import { PageBody, Panel, PanelHeader, Pill } from "../common/page"
import { RelativeTime } from "../common/relative-time"
import { useAppSession, useIsAdmin, type AppConnection } from "../shell/session-context"
import { ConnectDialog } from "./connect-dialog"
import { OAuthReturn } from "./oauth-return"
import { SlackPreview, TeamsPreview } from "./surface-preview"

const VERBS: Record<string, string> = {
  connected: "connected it",
  disconnected: "disconnected it",
  paused: "paused it",
  resumed: "resumed it",
  excluded: "left out",
  included: "included",
}

export function ConnectionDetail({
  connector,
  connection: conn,
}: {
  connector: Connector
  connection: AppConnection | null
}) {
  const { base, workspace, user, available } = useAppSession()
  const isAdmin = useIsAdmin()
  const router = useRouter()
  const [confirm, setConfirm] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [pending, startTransition] = useTransition()
  const [excluded, setExcluded] = useOptimistic(
    Object.fromEntries((conn?.streams ?? []).map((s) => [s.key, s.status === "excluded"])),
    (state, change: { key: string; excluded: boolean }) => ({
      ...state,
      [change.key]: change.excluded,
    }),
  )
  const state = conn ? stateOf(conn) : null
  const canConnect = isAdmin && available.includes(connector.id)
  const slug = workspace.slug
  const provider = connector.id

  const run = (
    work: () => Promise<{ ok: true } | { ok: false; error: string }>,
    success?: () => void,
  ) =>
    startTransition(async () => {
      const result = await work()
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      success?.()
      router.refresh()
    })

  const disconnect = () =>
    run(
      () => disconnectTool({ slug, provider }),
      () => {
        toast.success(`${connector.name} disconnected`, {
          description: `Everything read from it is being deleted: ${count(conn?.documents ?? 0, "document")} and their passages. Logged with counts.`,
        })
        router.push(`${base}/connections`)
      },
    )

  const toggleStream = (key: string, label: string, include: boolean) =>
    startTransition(async () => {
      setExcluded({ key, excluded: !include })
      const result = await setStreamExcluded({ slug, provider, stream: key, excluded: !include })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast(include ? `${label} included` : `${label} left out`, {
        description: include
          ? "Luno reads it again from the start."
          : "Nothing from it is fetched, and what was read is deleted.",
      })
      router.refresh()
    })

  const liveStreams = conn?.streams.filter((s) => s.status !== "excluded") ?? []

  return (
    <PageBody wide>
      <Suspense>
        <OAuthReturn name={connector.name} href={`${base}/connections/${connector.id}`} />
      </Suspense>
      <Link
        href={`${base}/connections`}
        className="inline-flex items-center gap-1.5 text-[13px] text-ink-3 hover:text-ink"
      >
        <ArrowLeftIcon className="size-3.5" strokeWidth={2} />
        Connections
      </Link>

      <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <LogoTile id={connector.id} size="lg" />
          <div className="min-w-0">
            <h1 className="font-serif text-[2rem] leading-tight tracking-[-0.015em]">
              {connector.name}
            </h1>
            <p className="mt-0.5 text-[13px] text-ink-3">
              {conn ? (
                <>
                  Connected by {conn.connected_by ?? "someone who has left"}
                  {conn.connected_at ? (
                    <>
                      {" "}
                      · <RelativeTime iso={conn.connected_at} />
                    </>
                  ) : null}{" "}
                  ·{" "}
                  {conn.mode === "sample"
                    ? "Halcyon sample company"
                    : connector.sync === "webhooks"
                      ? "live via webhooks"
                      : "polled every 5 minutes"}
                </>
              ) : (
                connector.blurb
              )}
            </p>
          </div>
        </div>
        {isAdmin ? (
          <div className="flex flex-wrap gap-2">
            {conn ? (
              <>
                <button
                  type="button"
                  disabled={pending || state === "paused"}
                  onClick={() =>
                    run(
                      () => syncTool({ slug, provider }),
                      () =>
                        toast.success(`Syncing ${connector.name}`, {
                          description: "Checking for anything new since the last run.",
                        }),
                    )
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-rule-strong bg-paper-raised px-3 text-[13px] hover:border-ink-3 disabled:opacity-50"
                >
                  <RefreshCwIcon className="size-3.5" strokeWidth={1.75} />
                  Sync now
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    const paused = state !== "paused"
                    run(
                      () => setPaused({ slug, provider, paused }),
                      () =>
                        toast(paused ? `${connector.name} paused` : `${connector.name} resumed`, {
                          description: paused
                            ? "What was read stays; nothing new is read."
                            : "Catching up from where it stopped.",
                        }),
                    )
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-rule-strong bg-paper-raised px-3 text-[13px] hover:border-ink-3 disabled:opacity-50"
                >
                  {state === "paused" ? (
                    <PlayIcon className="size-3.5" strokeWidth={1.75} />
                  ) : (
                    <PauseIcon className="size-3.5" strokeWidth={1.75} />
                  )}
                  {state === "paused" ? "Resume" : "Pause"}
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => setConfirm(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-[13px] text-signal hover:bg-signal-soft disabled:opacity-50"
                >
                  <Trash2Icon className="size-3.5" strokeWidth={1.75} />
                  Disconnect
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={!canConnect}
                onClick={() => setConnecting(true)}
                className="inline-flex h-9 items-center rounded-md bg-ink px-4 text-[13px] font-medium text-paper hover:opacity-90 disabled:opacity-40"
              >
                Connect {connector.name}
              </button>
            )}
          </div>
        ) : null}
      </div>

      {!conn && !canConnect ? (
        <p className="mt-4 text-[13px] text-ink-3">
          {!isAdmin
            ? "Workspace admins connect tools."
            : connector.comingSoon
              ? `${connector.name} is coming soon.`
              : workspace.sampleData
                ? `The sample company doesn’t use ${connector.name}. Create a workspace for your own tools to connect it.`
                : `${connector.name} isn’t set up on this deployment yet. An administrator needs to add its OAuth app.`}
        </p>
      ) : null}

      {conn ? (
        <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-rule bg-rule sm:grid-cols-4">
          {[
            ["Status", stateLabel(conn)],
            ["Documents read", conn.documents.toLocaleString("en-US")],
            [
              "Searchable passages",
              conn.embedded < conn.passages
                ? `${conn.embedded.toLocaleString("en-US")} of ${conn.passages.toLocaleString("en-US")}`
                : conn.passages.toLocaleString("en-US"),
            ],
            ["Last synced", conn.last_synced_at],
          ].map(([k, v]) => (
            <div key={k} className="bg-paper-raised px-4 py-3.5">
              <dt className="text-xs text-ink-3">{k}</dt>
              <dd
                className={cn(
                  "mt-1 text-[15px] font-semibold tabular-nums",
                  k === "Status" && (state === "reading" || state === "failing") && "text-signal",
                )}
              >
                {k === "Last synced" ? v ? <RelativeTime iso={v} /> : "Not yet" : v}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      {state === "failing" && conn?.last_error ? (
        <p
          role="alert"
          className="mt-4 rounded-lg border border-signal/30 bg-signal-soft px-4 py-3 text-[13px] text-signal"
        >
          {conn.last_error}
        </p>
      ) : null}

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          {conn?.streams.length ? (
            <Panel>
              <PanelHeader
                title="What Luno reads"
                meta={`${count(liveStreams.length, "place")} included`}
              />
              <ul className="divide-y divide-rule">
                {conn.streams.map((s) => {
                  const off = excluded[s.key] ?? s.status === "excluded"
                  const busy = !off && (s.status === "pending" || s.status === "running")
                  return (
                    <li key={s.key} className="flex items-center gap-3 px-4 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-2 truncate text-[13px] font-medium">
                          {busy ? (
                            <span className="live-dot size-1.5 shrink-0 rounded-full bg-signal text-signal" />
                          ) : null}
                          <span className="truncate">{s.label}</span>
                        </p>
                        <p
                          className={cn(
                            "truncate text-xs",
                            s.status === "error" ? "text-signal" : "text-ink-3",
                          )}
                        >
                          {s.status === "error"
                            ? (s.last_error ?? "Reading this stopped")
                            : off
                              ? "Left out · never fetched"
                              : s.detail}
                        </p>
                      </div>
                      <span className="hidden shrink-0 font-mono text-[11px] text-ink-3 tabular-nums sm:inline">
                        {off ? null : count(s.documents, "document")}
                        {!off && s.last_run_at ? (
                          <>
                            {" · "}
                            <RelativeTime iso={s.last_run_at} />
                          </>
                        ) : null}
                      </span>
                      {s.excludable && isAdmin ? (
                        <Switch
                          checked={!off}
                          disabled={pending}
                          aria-label={`Read ${s.label}`}
                          onCheckedChange={(v) => toggleStream(s.key, s.label, v)}
                        />
                      ) : !s.excludable ? (
                        <span
                          className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] text-ink-3"
                          title="Read with each person’s own access; can’t be left out on its own"
                        >
                          <LockIcon className="size-3" strokeWidth={2} />
                          Per person
                        </span>
                      ) : null}
                    </li>
                  )
                })}
                {connector.streams
                  .filter((s) => s.state === "never")
                  .map((s) => (
                    <li
                      key={s.name}
                      className="flex items-center gap-3 bg-paper px-4 py-2.5 text-[13px] text-ink-3"
                    >
                      <span className="min-w-0 flex-1 truncate">{s.name}</span>
                      <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px]">
                        <LockIcon className="size-3" strokeWidth={2} />
                        Never read
                      </span>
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

          {conn?.activity?.length ? (
            <Panel>
              <PanelHeader title="Recent activity" />
              <ul className="divide-y divide-rule">
                {(conn.activity ?? []).map((e) => (
                  <li
                    key={`${e.at}-${e.action}-${e.target}`}
                    className="grid grid-cols-[4.75rem_minmax(0,1fr)] gap-3 px-4 py-2.5 text-xs"
                  >
                    <RelativeTime iso={e.at} className="font-mono text-[11px] text-ink-3" />
                    <span className="min-w-0 text-ink-2">
                      {e.actor} {VERBS[e.action] ?? e.action}
                      {e.action === "excluded" || e.action === "included" ? ` ${e.target}` : ""}
                      {e.detail ? <span className="block text-ink-3">{e.detail}</span> : null}
                    </span>
                  </li>
                ))}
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
              Luno stops using {connector.name} at once and deletes everything it read from it:{" "}
              {count(conn?.documents ?? 0, "document")} and {count(conn?.passages ?? 0, "passage")},
              with their embeddings. The purge is written to the audit log with counts. You can
              connect it again later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={disconnect}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              Disconnect and delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ConnectDialog
        connector={connecting ? connector : null}
        slug={slug}
        workspaceName={workspace.name}
        userEmail={user.email}
        sample={workspace.sampleData}
        connection={conn ?? undefined}
        onClose={() => setConnecting(false)}
        onConnected={() => router.refresh()}
      />
    </PageBody>
  )
}
