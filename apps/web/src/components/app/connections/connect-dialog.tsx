"use client"

// Connecting a tool: the vendor’s consent screen, a choice of what Luno may read (left
// out means never fetched), then the first sync, with its real progress. In a sample
// workspace every tool is the Halcyon sample company’s, so consent is a rendition and
// nothing real is touched; real tools send the browser to the vendor to approve.
import { ArrowRightIcon, CheckIcon, LockIcon, RotateCwIcon } from "lucide-react"
import { useState, useTransition } from "react"

import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Progress } from "@/components/ui/progress"
import type { Schemas } from "@/lib/api/types"
import { connectTool, previewStreams, syncTool } from "@/lib/connections/actions"
import { count, percent } from "@/lib/connections/status"
import type { Connector, ConnectorId } from "@/lib/demo/providers"
import { cn } from "@/lib/utils"

import { ConnectorLogo, GoogleG, MicrosoftLogo } from "../common/logos"
import { LunoMark } from "../common/person"
import type { AppConnection } from "../shell/session-context"

type Step = "consent" | "scope" | "syncing"
type Preview = Schemas["StreamPreview"]

type DialogProps = {
  connector: Connector | null
  slug: string
  workspaceName: string
  userEmail: string
  /** Sample workspaces read the Halcyon sample company, never the real tool. */
  sample: boolean
  /** The tool’s connection once it exists, kept current by the caller while it syncs. */
  connection: AppConnection | undefined
  onClose: () => void
  onConnected: (id: ConnectorId) => void
}

export function ConnectDialog({ connector, ...props }: DialogProps) {
  return (
    <Dialog open={connector !== null} onOpenChange={(open) => (!open ? props.onClose() : null)}>
      <DialogContent className="gap-0 overflow-hidden border-rule bg-paper-raised p-0 text-ink sm:max-w-[520px]">
        {connector ? <Flow key={connector.id} connector={connector} {...props} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function Flow({
  connector,
  slug,
  workspaceName,
  userEmail,
  sample,
  connection,
  onClose,
  onConnected,
}: DialogProps & { connector: Connector }) {
  const [step, setStep] = useState<Step>("consent")
  const [streams, setStreams] = useState<Preview[] | null>(null)
  const [chosen, setChosen] = useState<Record<string, boolean>>({})
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const never = connector.streams.filter((s) => s.state === "never")

  const start = (exclude: string[]) => {
    setError(null)
    startTransition(async () => {
      const result = await connectTool({ slug, provider: connector.id, exclude })
      if (!result.ok) {
        setError(result.error)
        return
      }
      if (result.data.authorize_url) {
        window.location.assign(result.data.authorize_url)
        return
      }
      setStep("syncing")
      onConnected(connector.id)
    })
  }

  const allow = () => {
    setError(null)
    startTransition(async () => {
      const result = await previewStreams({ slug, provider: connector.id })
      if (!result.ok) {
        setError(result.error)
        return
      }
      // Real tools list what they hold only after access is granted.
      if (!result.data.length) {
        start([])
        return
      }
      setStreams(result.data)
      setChosen(Object.fromEntries(result.data.map((s) => [s.key, !s.excluded])))
      setStep("scope")
    })
  }

  const excludable = streams?.filter((s) => s.excludable) ?? []
  const leftOut = excludable.filter((s) => !chosen[s.key]).map((s) => s.key)

  return (
    <>
      <DialogTitle className="sr-only">Connect {connector.name}</DialogTitle>
      <DialogDescription className="sr-only">
        Authorize Luno, choose what it reads, and start the first sync.
      </DialogDescription>

      {step === "consent" && !sample ? (
        <LiveConsent
          connector={connector}
          pending={pending}
          error={error}
          onCancel={onClose}
          onContinue={() => start([])}
        />
      ) : step === "consent" ? (
        <>
          <Consent
            connector={connector}
            workspaceName={workspaceName}
            userEmail={userEmail}
            pending={pending}
            onCancel={onClose}
            onAllow={allow}
          />
          <Footnote error={error} sample={sample} connector={connector} />
        </>
      ) : step === "scope" ? (
        <div>
          <Header connector={connector} title="Choose what Luno reads" />
          <div className="max-h-[52vh] overflow-y-auto px-6 py-4">
            <p className="text-[13px] leading-relaxed text-ink-2">
              Anything you leave out is never fetched. You can change this later on the tool’s page
              or in Settings → Privacy.
            </p>
            <ul className="mt-4 divide-y divide-rule rounded-md border border-rule">
              {(streams ?? []).map((s) => (
                <li key={s.key}>
                  <label
                    className={cn(
                      "flex items-center gap-3 px-3 py-2.5 text-[13px]",
                      s.excludable ? "cursor-pointer hover:bg-paper-sunken" : "text-ink-2",
                    )}
                  >
                    <Checkbox
                      checked={s.excludable ? chosen[s.key] : true}
                      disabled={!s.excludable}
                      onCheckedChange={(v) => setChosen((c) => ({ ...c, [s.key]: v === true }))}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-ink">{s.label}</span>
                      <span className="block truncate text-xs text-ink-3">
                        {s.excludable
                          ? s.detail
                          : "Read with each person’s own access; can’t be left out on its own"}
                      </span>
                    </span>
                    {s.excludable && !chosen[s.key] ? (
                      <span className="shrink-0 font-mono text-[11px] text-signal">Left out</span>
                    ) : null}
                  </label>
                </li>
              ))}
              {never.map((s) => (
                <li
                  key={s.name}
                  className="flex items-center gap-3 bg-paper px-3 py-2.5 text-[13px] text-ink-3"
                >
                  <LockIcon aria-hidden className="size-3.5" strokeWidth={2} />
                  <span className="flex-1">{s.name}</span>
                  <span className="font-mono text-[11px]">Never read</span>
                </li>
              ))}
            </ul>
            {error ? (
              <p role="alert" className="mt-3 text-[13px] text-signal">
                {error}
              </p>
            ) : null}
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-rule bg-paper px-6 py-3">
            <span className="font-mono text-[11px] text-ink-3">
              {excludable.length - leftOut.length} of {excludable.length} selected
            </span>
            <button
              type="button"
              disabled={pending}
              onClick={() => start(leftOut)}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-ink px-4 text-sm font-medium text-paper hover:opacity-90 disabled:opacity-60"
            >
              {pending ? "Connecting…" : "Start syncing"}
              <ArrowRightIcon className="size-3.5" strokeWidth={2} />
            </button>
          </div>
        </div>
      ) : (
        <Syncing connector={connector} slug={slug} connection={connection} onClose={onClose} />
      )}
    </>
  )
}

function Syncing({
  connector,
  slug,
  connection,
  onClose,
}: {
  connector: Connector
  slug: string
  connection: AppConnection | undefined
  onClose: () => void
}) {
  const [pending, startTransition] = useTransition()
  const [retryError, setRetryError] = useState<string | null>(null)
  const status = connection?.status ?? "connecting"
  const failing = status === "error"
  const mapped = connection !== undefined && status !== "connecting"
  const live = connection?.streams.filter((s) => s.status !== "excluded") ?? []
  const read = mapped && live.every((s) => s.backfill_done)
  const done = mapped && !failing && connection !== undefined && !connection.syncing
  const progress = connection?.progress ?? 0.05

  return (
    <div>
      <Header
        connector={connector}
        title={
          failing
            ? `${connector.name} needs attention`
            : done
              ? `${connector.name} is connected`
              : `Connecting ${connector.name}`
        }
      />
      <div className="px-6 py-6" aria-live="polite">
        <div className="flex items-center justify-between text-[13px]">
          <span className={cn(done || failing ? "text-ink" : "shimmer-text")}>
            {failing
              ? "The first sync stopped"
              : done
                ? "Everything is read and searchable"
                : read
                  ? "Making what was read searchable"
                  : "Checking permissions and reading, newest first"}
          </span>
          <span className="font-mono text-[11px] text-ink-3 tabular-nums">
            {percent(done ? 1 : progress)}%
          </span>
        </div>
        <Progress
          value={percent(done ? 1 : progress)}
          className="mt-3 h-1.5 bg-rule [&>div]:bg-ink"
        />
        <ul className="mt-5 space-y-2 font-mono text-[11px] text-ink-3">
          <Line done={mapped}>
            Permissions mapped to{" "}
            {connector.id === "slack" || connector.id === "teams"
              ? "channel members"
              : "people and groups"}
          </Line>
          <Line done={read}>
            {count(connection?.documents ?? 0, "document")} read
            {connection && live.length ? ` from ${count(live.length, "place")}` : ""}
          </Line>
          <Line done={done}>
            {connection?.passages
              ? `${connection.embedded.toLocaleString("en-US")} of ${count(connection.passages, "passage")} searchable`
              : "Passages indexed for search"}
          </Line>
        </ul>
        {failing ? (
          <p role="alert" className="mt-5 text-[13px] leading-relaxed text-signal">
            {connection?.last_error ?? "Something went wrong while reading."} {retryError}
          </p>
        ) : (
          <p className="mt-5 text-[13px] leading-relaxed text-ink-2">
            You can close this. Luno keeps reading and answers from what it has so far.
          </p>
        )}
      </div>
      <div className="flex justify-end gap-2 border-t border-rule bg-paper px-6 py-3">
        {failing ? (
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await syncTool({ slug, provider: connector.id })
                setRetryError(result.ok ? null : result.error)
              })
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-rule-strong px-3.5 text-sm hover:border-ink-3 disabled:opacity-60"
          >
            <RotateCwIcon className="size-3.5" strokeWidth={1.75} />
            Try again
          </button>
        ) : null}
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-9 items-center rounded-md bg-ink px-4 text-sm font-medium text-paper hover:opacity-90"
        >
          {done ? "Done" : "Continue in the background"}
        </button>
      </div>
    </div>
  )
}

function Footnote({
  error,
  sample,
  connector,
}: {
  error: string | null
  sample: boolean
  connector: Connector
}) {
  if (!error && !sample) return null
  return (
    <div className="border-t border-rule bg-paper px-6 py-3 text-xs leading-relaxed">
      {error ? (
        <p role="alert" className="text-signal">
          {error}
        </p>
      ) : (
        <p className="text-ink-3">
          Sample workspace: this connects the Halcyon sample company’s {connector.name}. No real{" "}
          {connector.name} account is touched.
        </p>
      )}
    </div>
  )
}

function Line({ done, children }: { done: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2">
      {done ? (
        <CheckIcon aria-hidden className="size-3 text-ok" strokeWidth={2.5} />
      ) : (
        <span aria-hidden className="inline-flex size-3 items-center justify-center">
          <span className="live-dot size-1.5 rounded-full bg-signal text-signal" />
        </span>
      )}
      <span className={done ? "text-ink-2" : undefined}>{children}</span>
    </li>
  )
}

function Header({ connector, title }: { connector: Connector; title: string }) {
  return (
    <div className="flex items-center gap-3 border-b border-rule px-6 py-4">
      <span className="inline-flex size-9 items-center justify-center rounded-md border border-rule bg-paper [&_svg]:size-5">
        <ConnectorLogo id={connector.id} />
      </span>
      <div>
        <p className="font-mono text-[11px] tracking-[0.06em] text-ink-3 uppercase">
          {connector.name}
        </p>
        <p className="text-[15px] font-semibold">{title}</p>
      </div>
    </div>
  )
}

/** A real tool: say plainly what happens and what Luno reads, then hand over to the
 * tool’s own consent page. Nothing here imitates the vendor’s screen. */
function LiveConsent({
  connector,
  pending,
  error,
  onCancel,
  onContinue,
}: {
  connector: Connector
  pending: boolean
  error: string | null
  onCancel: () => void
  onContinue: () => void
}) {
  return (
    <div>
      <Header connector={connector} title={`Connect ${connector.name}`} />
      <div className="px-6 py-5">
        <p className="text-[13px] leading-relaxed text-ink-2">
          You’ll approve access on {connector.name}’s own page, then come back here while Luno
          reads, newest first.
        </p>
        <p className="mt-5 font-mono text-[11px] tracking-[0.08em] text-ink-3 uppercase">
          What Luno reads
        </p>
        <ul className="mt-2 space-y-1.5 text-[13px] text-ink">
          {connector.reads.map((r) => (
            <li key={r} className="flex items-start gap-2">
              <CheckIcon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-ok" strokeWidth={2} />
              {r}
            </li>
          ))}
        </ul>
        <p className="mt-5 font-mono text-[11px] tracking-[0.08em] text-ink-3 uppercase">
          Who sees it
        </p>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-2">{connector.permissions}</p>
        {error ? (
          <p role="alert" className="mt-4 text-[13px] text-signal">
            {error}
          </p>
        ) : null}
      </div>
      <div className="flex items-center justify-end gap-2 border-t border-rule bg-paper px-6 py-3">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex h-9 items-center rounded-md px-3.5 text-sm text-ink-2 hover:bg-paper-sunken"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={onContinue}
          className="inline-flex h-9 items-center gap-2 rounded-md bg-ink px-4 text-sm font-medium text-paper hover:opacity-90 disabled:opacity-60"
        >
          {pending ? "Opening…" : `Continue to ${connector.name}`}
          <ArrowRightIcon className="size-3.5" strokeWidth={2} />
        </button>
      </div>
    </div>
  )
}

function Consent({
  connector,
  workspaceName,
  userEmail,
  pending,
  onCancel,
  onAllow,
}: {
  connector: Connector
  workspaceName: string
  userEmail: string
  pending: boolean
  onCancel: () => void
  onAllow: () => void
}) {
  if (connector.consent === "slack") {
    return (
      <div className="px-8 py-8">
        <div className="flex items-center justify-center gap-4">
          <LunoMark size="lg" />
          <span className="text-ink-3">⇄</span>
          <span className="inline-flex size-10 items-center justify-center rounded-lg bg-ink font-serif text-lg text-paper">
            {workspaceName.charAt(0)}
          </span>
        </div>
        <h3 className="mt-6 text-center text-xl font-bold tracking-[-0.01em]">
          Luno is requesting permission to access the {workspaceName} Slack workspace
        </h3>
        <p className="mt-6 text-sm font-semibold">What will Luno be able to view?</p>
        <ScopeList scopes={connector.scopes.slice(0, 3)} />
        <p className="mt-5 text-sm font-semibold">What will Luno be able to do?</p>
        <ScopeList scopes={connector.scopes.slice(3)} />
        <div className="mt-8 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="h-10 rounded-md border border-rule-strong text-sm font-semibold hover:bg-paper-sunken"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onAllow}
            disabled={pending}
            className="h-10 rounded-md bg-slack text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
          >
            Allow
          </button>
        </div>
      </div>
    )
  }

  if (connector.consent === "google") {
    return (
      <div>
        <div className="flex items-center gap-2 border-b border-rule px-6 py-3 text-[13px] text-ink-2">
          <GoogleG className="size-4" />
          Sign in with Google
        </div>
        <div className="px-8 py-7">
          <h3 className="text-[1.5rem] leading-tight">
            Luno wants additional access to your Google Account
          </h3>
          <p className="mt-3 inline-flex rounded-full border border-rule px-3 py-1 text-[13px]">
            {userEmail}
          </p>
          <p className="mt-5 text-sm text-ink-2">Select what Luno can access</p>
          <ul className="mt-3 divide-y divide-rule border-y border-rule">
            {connector.scopes.map((s) => (
              <li key={s.label} className="flex items-start gap-3 py-3 text-sm">
                <Checkbox defaultChecked className="mt-0.5" aria-label={s.label} />
                <span>
                  {s.label}
                  {s.detail ? (
                    <span className="block font-mono text-[11px] text-ink-3">{s.detail}</span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs leading-relaxed text-ink-3">
            Luno only reads. Gmail stays private to each mailbox owner, and Drive files keep their
            sharing.
          </p>
          <div className="mt-6 flex justify-end gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="h-9 rounded-full px-5 text-sm font-medium text-google hover:bg-google/8"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onAllow}
              disabled={pending}
              className="h-9 rounded-full bg-google px-6 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60"
            >
              Continue
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (connector.consent === "microsoft") {
    return (
      <div className="px-9 py-8">
        <div className="mb-5 flex items-center gap-2 text-[15px] font-semibold text-ink-2">
          <MicrosoftLogo className="size-5" />
          Microsoft
        </div>
        <p className="text-sm text-ink-3">{userEmail}</p>
        <h3 className="mt-2 text-2xl font-semibold">Permissions requested</h3>
        <p className="mt-1 text-sm text-ink-3">Review for your organization</p>
        <div className="mt-4 flex items-center gap-3">
          <LunoMark size="lg" />
          <div>
            <p className="text-sm font-semibold">Luno</p>
            <p className="text-xs text-ink-3">luno.so · verified publisher</p>
          </div>
        </div>
        <p className="mt-5 text-sm">This app would like to:</p>
        <ul className="mt-2 space-y-2 text-sm text-ink-2">
          {connector.scopes.map((s) => (
            <li key={s.label} className="flex gap-2">
              <CheckIcon
                aria-hidden
                className="mt-0.5 size-3.5 shrink-0 text-microsoft"
                strokeWidth={2.5}
              />
              <span>
                {s.label}
                {s.detail ? (
                  <span className="ml-1 font-mono text-[11px] text-ink-3">{s.detail}</span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
        <label className="mt-5 flex items-start gap-2 text-[13px] text-ink-2">
          <Checkbox defaultChecked className="mt-0.5" />
          Consent on behalf of your organization
        </label>
        <div className="mt-7 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-8 min-w-24 bg-paper-sunken px-4 text-sm hover:bg-rule"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onAllow}
            disabled={pending}
            className="h-8 min-w-24 bg-microsoft px-4 text-sm text-white hover:opacity-90 disabled:opacity-60"
          >
            Accept
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="px-8 py-8 text-center">
      <div className="flex items-center justify-center gap-4">
        <LunoMark size="lg" />
        <span className="font-mono text-ink-3">···</span>
        <span className="inline-flex size-10 items-center justify-center rounded-lg border border-rule bg-paper [&_svg]:size-6">
          <ConnectorLogo id={connector.id} />
        </span>
      </div>
      <h3 className="mt-6 text-xl font-semibold">Authorize Luno to access {connector.name}</h3>
      <p className="mt-1 text-sm text-ink-3">for the {workspaceName} workspace</p>
      <ul className="mx-auto mt-6 max-w-sm space-y-2 text-left text-sm">
        {connector.scopes.map((s) => (
          <li key={s.label} className="flex gap-2.5 rounded-md border border-rule px-3 py-2">
            <CheckIcon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-ok" strokeWidth={2.5} />
            <span>
              {s.label}
              {s.detail ? <span className="block text-xs text-ink-3">{s.detail}</span> : null}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-8 grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="h-10 rounded-md border border-rule-strong text-sm font-medium hover:bg-paper-sunken"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onAllow}
          disabled={pending}
          className="h-10 rounded-md bg-ink text-sm font-medium text-paper hover:opacity-90 disabled:opacity-60"
        >
          Authorize
        </button>
      </div>
    </div>
  )
}

function ScopeList({ scopes }: { scopes: Connector["scopes"] }) {
  return (
    <ul className="mt-2 divide-y divide-rule rounded-md border border-rule">
      {scopes.map((s) => (
        <li key={s.label} className="px-3 py-2.5 text-[13px]">
          <span className="font-medium">{s.label}</span>
          {s.detail ? <span className="block text-xs text-ink-3">{s.detail}</span> : null}
        </li>
      ))}
    </ul>
  )
}
