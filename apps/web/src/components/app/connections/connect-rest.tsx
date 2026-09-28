"use client"

// One click to connect every recommended tool that isn’t connected yet, for when a demo
// (or a new workspace) started with only a few. Each still goes through the same action
// as the full connect flow, and lands in the audit log.
import { useRouter } from "next/navigation"
import { useTransition } from "react"
import { toast } from "sonner"

import { connectorById, halcyonTools } from "@/lib/demo/providers"
import { setConnections } from "@/lib/demo/server-actions"
import { addAudit } from "@/lib/demo/store"
import { cn } from "@/lib/utils"

import { ConnectorLogo } from "../common/logos"
import { useAppSession } from "../shell/session-context"

function useConnectRest() {
  const { connected } = useAppSession()
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const missing = halcyonTools.filter((id) => !connected.includes(id))
  const connectRest = () =>
    startTransition(async () => {
      await setConnections({ connect: missing })
      for (const id of missing) {
        addAudit({
          actor: "tom",
          verb: "connected",
          object: connectorById[id].name,
          category: "connection",
        })
      }
      toast.success(`Connected ${missing.length} ${missing.length === 1 ? "tool" : "tools"}`, {
        description: "Luno is reading them now, newest first.",
      })
      router.refresh()
    })
  return { missing, pending, connectRest }
}

export function ConnectRestButton({
  label = "Connect the rest",
  className,
}: {
  label?: string
  className?: string
}) {
  const { missing, pending, connectRest } = useConnectRest()
  if (!missing.length) return null
  return (
    <button
      type="button"
      disabled={pending}
      onClick={connectRest}
      className={cn(
        "inline-flex h-8 shrink-0 items-center rounded-md bg-ink px-3 text-xs font-medium text-paper transition-opacity hover:opacity-90 disabled:opacity-60",
        className,
      )}
    >
      {pending ? "Connecting…" : label}
    </button>
  )
}

/** A quiet note under Ask when answers will be thin because tools are missing. */
export function ConnectRestNotice({ className }: { className?: string }) {
  const { missing } = useConnectRest()
  if (!missing.length) return null
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-3 rounded-lg border border-rule bg-paper-raised px-3.5 py-2.5",
        className,
      )}
    >
      <span className="flex -space-x-1">
        {missing.slice(0, 5).map((id) => (
          <span
            key={id}
            className="inline-flex size-6 items-center justify-center rounded-full bg-paper ring-1 ring-rule [&_svg]:size-3.5"
          >
            <ConnectorLogo id={id} />
          </span>
        ))}
      </span>
      <p className="min-w-0 flex-1 text-[13px] text-ink-2">
        {missing.length} of {halcyonTools.length} recommended tools aren’t connected, so some
        answers will be thin.
      </p>
      <ConnectRestButton />
    </div>
  )
}
