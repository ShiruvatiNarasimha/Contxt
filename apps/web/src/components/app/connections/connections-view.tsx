"use client"

import { ArrowRightIcon, CheckIcon, MessageSquareTextIcon } from "lucide-react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"

import { syncProgress, useNow } from "@/lib/demo/hooks"
import {
  categories,
  connectorById,
  connectors,
  type Category,
  type Connector,
  type ConnectorId,
} from "@/lib/demo/providers"
import { addAudit } from "@/lib/demo/store"
import { cn } from "@/lib/utils"

import { LogoTile } from "../common/logos"
import { PageBody, PageHeader, Pill } from "../common/page"
import { useAppSession } from "../shell/session-context"
import { ConnectDialog } from "./connect-dialog"
import { ConnectRestButton } from "./connect-rest"

export function ConnectionsView() {
  const { base, connections, workspace, user } = useAppSession()
  const params = useSearchParams()
  const router = useRouter()
  const requested = params.get("connect") as ConnectorId | null
  const [dismissed, setDismissed] = useState<string | null>(null)
  const [manual, setManual] = useState<Connector | null>(null)
  const [category, setCategory] = useState<Category | "All">("All")
  const now = useNow()

  const autoOpen =
    requested && requested !== dismissed && connectorById[requested] && !connections[requested]
      ? connectorById[requested]
      : null
  const open = manual ?? autoOpen

  const connectedList = connectors.filter((c) => connections[c.id])
  const totalDocs = connectedList.reduce((a, c) => a + c.documents, 0)
  const shown = connectors.filter((c) => category === "All" || c.category === category)

  return (
    <PageBody wide>
      <PageHeader
        title="Connections"
        description="Muse reads each tool with the permissions it already has, and keeps them in sync. Connect more tools to widen what it can answer from."
        actions={
          <ConnectRestButton label="Connect all recommended" className="h-9 px-3.5 text-[13px]" />
        }
      />

      <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-rule bg-rule sm:grid-cols-4">
        {[
          ["Connected", `${connectedList.length} of ${connectors.length}`],
          ["Documents read", totalDocs.toLocaleString("en-US")],
          ["Freshness", connectedList.some((c) => c.sync === "webhooks") ? "Within minutes" : "—"],
          ["Excluded before reading", "3 locations"],
        ].map(([k, v]) => (
          <div key={k} className="bg-paper-raised px-4 py-3.5">
            <dt className="text-xs text-ink-3">{k}</dt>
            <dd className="mt-1 text-lg font-semibold tracking-[-0.01em]">{v}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-8 flex flex-wrap gap-1.5">
        {(["All", ...categories] as const).map((c) => (
          <button
            key={c}
            type="button"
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
        {shown.map((c) => {
          const conn = connections[c.id]
          const p = conn ? syncProgress(conn.at, now) : 0
          const syncing = Boolean(conn) && now > 0 && p < 1
          return (
            <li key={c.id} className="flex flex-col rounded-lg border border-rule bg-paper-raised">
              <div className="flex items-start gap-3 p-4">
                <LogoTile id={c.id} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-semibold">{c.name}</p>
                    {conn ? (
                      syncing ? (
                        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-signal">
                          <span className="live-dot size-1.5 rounded-full bg-signal" />
                          {Math.round(p * 100)}%
                        </span>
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
                      Muse answers in {c.name} too
                    </p>
                  ) : null}
                </div>
              </div>
              <div className="mt-auto flex items-center justify-between gap-3 border-t border-rule px-4 py-2.5">
                <span className="truncate font-mono text-[11px] text-ink-3">
                  {conn
                    ? syncing
                      ? `Reading history · ${Math.round(p * c.documents).toLocaleString("en-US")} ${c.short ?? c.unit}`
                      : `${c.documents.toLocaleString("en-US")} ${c.short ?? c.unit} · ${c.sync} · ${c.lag}`
                    : `${c.vendor}`}
                </span>
                {conn ? (
                  <Link
                    href={`${base}/connections/${c.id}`}
                    className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-ink hover:text-signal"
                  >
                    Manage
                    <ArrowRightIcon className="size-3" strokeWidth={2} />
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled={c.comingSoon}
                    onClick={() => (c.comingSoon ? null : setManual(c))}
                    className="inline-flex h-7 shrink-0 items-center rounded-md border border-rule-strong px-2.5 text-xs font-medium transition-colors hover:border-ink-3 disabled:opacity-40"
                  >
                    {c.comingSoon ? "Join waitlist" : "Connect"}
                  </button>
                )}
              </div>
            </li>
          )
        })}
      </ul>

      <ConnectDialog
        connector={open}
        workspaceName={workspace.name}
        userEmail={user.email}
        onClose={() => {
          setManual(null)
          if (requested) {
            setDismissed(requested)
            router.replace(`${base}/connections`)
          }
        }}
        onConnected={(id) => {
          addAudit({
            actor: "tom",
            verb: "connected",
            object: connectorById[id].name,
            category: "connection",
          })
          toast.success(`${connectorById[id].name} connected`, {
            description: "Muse is reading it now, newest first.",
          })
          router.refresh()
        }}
      />
    </PageBody>
  )
}
