"use client"

import { ArrowRightIcon, CheckIcon, MessageSquareTextIcon } from "lucide-react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"

import { count, percent, stateOf, totals } from "@/lib/connections/status"
import {
  categories,
  connectorById,
  connectors,
  isConnectorId,
  type Category,
  type Connector,
  type ConnectorId,
} from "@/lib/demo/providers"
import { cn } from "@/lib/utils"

import { LogoTile } from "../common/logos"
import { PageBody, PageHeader, Pill } from "../common/page"
import { useAppSession, useIsAdmin, type AppConnection } from "../shell/session-context"
import { ConnectDialog } from "./connect-dialog"
import { ConnectRestButton } from "./connect-rest"

export function ConnectionsView({ exclusions }: { exclusions: number }) {
  const { base, connections, available, workspace, user } = useAppSession()
  const isAdmin = useIsAdmin()
  const params = useSearchParams()
  const router = useRouter()
  const requested = params.get("connect")
  const [dismissed, setDismissed] = useState<string | null>(null)
  const [manual, setManual] = useState<Connector | null>(null)
  const [category, setCategory] = useState<Category | "All">("All")

  const autoOpen =
    isAdmin &&
    requested &&
    requested !== dismissed &&
    isConnectorId(requested) &&
    available.includes(requested) &&
    !connections[requested]
      ? connectorById[requested]
      : null
  const open = manual ?? autoOpen

  const connected = Object.values(connections).filter((c) => c !== undefined)
  const sum = totals(connected)
  const shown = connectors.filter((c) => category === "All" || c.category === category)

  return (
    <PageBody wide>
      <PageHeader
        title="Connections"
        description="Luno reads each tool with the permissions it already has, and keeps them in sync. Connect more tools to widen what it can answer from."
        actions={
          isAdmin ? (
            <ConnectRestButton label="Connect all recommended" className="h-9 px-3.5 text-[13px]" />
          ) : null
        }
      />

      {workspace.sampleData ? (
        <p className="mt-4 max-w-[70ch] text-[13px] leading-relaxed text-ink-3">
          This is a sample workspace: every tool here is the Halcyon sample company’s, so connecting
          one reads its sample content and never touches a real account.
        </p>
      ) : null}

      <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-rule bg-rule sm:grid-cols-4">
        {[
          [
            "Connected",
            available.length ? `${connected.length} of ${available.length}` : `${connected.length}`,
          ],
          ["Documents read", sum.documents.toLocaleString("en-US")],
          [
            "Searchable passages",
            sum.embedded < sum.passages
              ? `${sum.embedded.toLocaleString("en-US")} of ${sum.passages.toLocaleString("en-US")}`
              : sum.passages.toLocaleString("en-US"),
          ],
          ["Left out before reading", count(exclusions, "place")],
        ].map(([k, v]) => (
          <div key={k} className="bg-paper-raised px-4 py-3.5">
            <dt className="text-xs text-ink-3">{k}</dt>
            <dd className="mt-1 text-lg font-semibold tracking-[-0.01em] tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-8 flex flex-wrap gap-1.5">
        {(["All", ...categories] as const).map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={category === c}
            onClick={() => setCategory(c)}
            className={cn(
              "h-8 rounded-full border px-3 text-[13px] transition-colors",
              category === c
                ? "border-ink bg-ink text-paper"
                : "border-rule-strong bg-paper-raised text-ink-2 hover:border-ink-3",
            )}
          >
            {c}
          </button>
        ))}
      </div>

      <ul className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((c) => (
          <ToolCard
            key={c.id}
            connector={c}
            connection={connections[c.id]}
            canConnect={isAdmin && available.includes(c.id)}
            reason={
              c.comingSoon
                ? null
                : !available.includes(c.id)
                  ? workspace.sampleData
                    ? "Not in the sample company"
                    : "Not set up on this deployment"
                  : !isAdmin
                    ? "An admin connects tools"
                    : null
            }
            href={`${base}/connections/${c.id}`}
            onConnect={() => setManual(c)}
          />
        ))}
      </ul>

      <ConnectDialog
        connector={open}
        slug={workspace.slug}
        workspaceName={workspace.name}
        userEmail={user.email}
        sample={workspace.sampleData}
        connection={open ? connections[open.id] : undefined}
        onClose={() => {
          setManual(null)
          if (requested) {
            setDismissed(requested)
            router.replace(`${base}/connections`)
          }
        }}
        onConnected={(id: ConnectorId) => {
          toast.success(`${connectorById[id].name} connected`, {
            description: "Luno is reading it now, newest first.",
          })
          router.refresh()
        }}
      />
    </PageBody>
  )
}

function ToolCard({
  connector: c,
  connection: conn,
  canConnect,
  reason,
  href,
  onConnect,
}: {
  connector: Connector
  connection: AppConnection | undefined
  canConnect: boolean
  reason: string | null
  href: string
  onConnect: () => void
}) {
  const state = conn ? stateOf(conn) : null
  return (
    <li className="flex flex-col rounded-lg border border-rule bg-paper-raised">
      <div className="flex items-start gap-3 p-4">
        <LogoTile id={c.id} size="md" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-sm font-semibold">{c.name}</p>
            {conn ? (
              state === "reading" || state === "connecting" ? (
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-signal tabular-nums">
                  <span className="live-dot size-1.5 rounded-full bg-signal" />
                  {percent(conn.progress)}%
                </span>
              ) : state === "failing" ? (
                <Pill tone="signal">Needs attention</Pill>
              ) : state === "paused" ? (
                <Pill tone="muted">Paused</Pill>
              ) : (
                <Pill tone="ok">
                  <CheckIcon className="size-2.5" strokeWidth={3} />
                  Connected
                </Pill>
              )
            ) : c.comingSoon ? (
              <Pill tone="muted">Soon</Pill>
            ) : null}
          </div>
          <p className="mt-1 text-[13px] leading-snug text-ink-3">{c.blurb}</p>
          {c.surface ? (
            <p className="mt-2 inline-flex items-center gap-1.5 font-mono text-[10px] text-ink-3">
              <MessageSquareTextIcon className="size-3" strokeWidth={1.75} />
              Luno answers in {c.name} too
            </p>
          ) : null}
        </div>
      </div>
      <div className="mt-auto flex items-center justify-between gap-3 border-t border-rule px-4 py-2.5">
        <span className="truncate font-mono text-[11px] text-ink-3">
          {conn
            ? state === "failing"
              ? (conn.last_error ?? "The last sync stopped")
              : state === "reading" || state === "connecting"
                ? `Reading · ${count(conn.documents, "document")} so far`
                : `${count(conn.documents, "document")} · ${count(conn.passages, "passage")}`
            : (reason ?? c.vendor)}
        </span>
        {conn ? (
          <Link
            href={href}
            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-ink hover:text-signal"
          >
            Manage
            <ArrowRightIcon className="size-3" strokeWidth={2} />
          </Link>
        ) : (
          <button
            type="button"
            disabled={!canConnect}
            onClick={onConnect}
            className="inline-flex h-7 shrink-0 items-center rounded-md border border-rule-strong px-2.5 text-xs font-medium transition-colors hover:border-ink-3 disabled:opacity-40"
          >
            {c.comingSoon ? "Soon" : "Connect"}
          </button>
        )}
      </div>
    </li>
  )
}
