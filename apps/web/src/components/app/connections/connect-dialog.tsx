"use client"

// Connecting a tool, as it would feel for real: the vendor’s consent screen, a choice
// of what Luno may read (exclusions happen before anything is fetched), then the first
// sync starting. Consent screens are simplified renditions, not the vendors’ own pages.
import { ArrowRightIcon, CheckIcon, LockIcon } from "lucide-react"
import { useState, useTransition } from "react"

import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Progress } from "@/components/ui/progress"
import { easeOut, useTicker } from "@/lib/demo/hooks"
import type { Connector } from "@/lib/demo/providers"
import { setConnections } from "@/lib/demo/server-actions"
import { cn } from "@/lib/utils"

import { ConnectorLogo, GoogleG, MicrosoftLogo } from "../common/logos"
import { LunoMark } from "../common/person"

type Step = "consent" | "scope" | "syncing"

export function ConnectDialog({
  connector,
  workspaceName,
  userEmail,
  onClose,
  onConnected,
}: {
  connector: Connector | null
  workspaceName: string
  userEmail: string
  onClose: () => void
  onConnected: (id: Connector["id"]) => void
}) {
  return (
    <Dialog open={connector !== null} onOpenChange={(open) => (!open ? onClose() : null)}>
      <DialogContent className="gap-0 overflow-hidden border-rule bg-paper-raised p-0 text-ink sm:max-w-[520px]">
        {connector ? (
          <Flow
            key={connector.id}
            connector={connector}
            workspaceName={workspaceName}
            userEmail={userEmail}
            onClose={onClose}
            onConnected={onConnected}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function Flow({
  connector,
  workspaceName,
  userEmail,
  onClose,
  onConnected,
}: {
  connector: Connector
  workspaceName: string
  userEmail: string
  onClose: () => void
  onConnected: (id: Connector["id"]) => void
}) {
  const [step, setStep] = useState<Step>("consent")
  const readable = connector.streams.filter((s) => s.state !== "never")
  const [chosen, setChosen] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(readable.map((s) => [s.name, s.state !== "excluded"])),
  )
  const [t, setT] = useState(0)
  const [pending, startTransition] = useTransition()
  const [done, setDone] = useState(false)
  useTicker(step === "syncing" && !done, setT)

  const start = () => {
    setStep("syncing")
    startTransition(async () => {
      await setConnections({ connect: [connector.id] })
      onConnected(connector.id)
      window.setTimeout(() => setDone(true), 2600)
    })
  }

  const progress = easeOut(t / 2800) * 0.18
  const total =
    readable.filter((s) => chosen[s.name]).reduce((a, s) => a + s.count, 0) ||
    connector.documents ||
    1200

  return (
    <>
      <DialogTitle className="sr-only">Connect {connector.name}</DialogTitle>
      <DialogDescription className="sr-only">
        Authorize Luno, choose what it reads, and start the first sync.
      </DialogDescription>

      {step === "consent" ? (
        <Consent
          connector={connector}
          workspaceName={workspaceName}
          userEmail={userEmail}
          onCancel={onClose}
          onAllow={() => (readable.length ? setStep("scope") : start())}
        />
      ) : step === "scope" ? (
        <div>
          <Header connector={connector} title="Choose what Luno reads" />
          <div className="max-h-[52vh] overflow-y-auto px-6 py-4">
            <p className="text-[13px] leading-relaxed text-ink-2">
              Anything you leave out is never fetched. You can change this later in Settings →
              Privacy.
            </p>
            <ul className="mt-4 divide-y divide-rule rounded-md border border-rule">
              {readable.map((s) => (
                <li key={s.name}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-[13px] hover:bg-paper-sunken">
                    <Checkbox
                      checked={chosen[s.name]}
                      onCheckedChange={(v) => setChosen((c) => ({ ...c, [s.name]: v === true }))}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-ink">{s.name}</span>
                      <span className="block truncate text-xs text-ink-3">{s.detail}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-ink-3 tabular-nums">
                      {s.count
                        ? `${s.count.toLocaleString("en-US")} ${s.unit}`
                        : s.state === "excluded"
                          ? "left out"
                          : ""}
                    </span>
                  </label>
                </li>
              ))}
              {connector.streams
                .filter((s) => s.state === "never")
                .map((s) => (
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
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-rule bg-paper px-6 py-3">
            <span className="font-mono text-[11px] text-ink-3">
              {readable.filter((s) => chosen[s.name]).length} of {readable.length} selected
            </span>
            <button
              type="button"
              onClick={start}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-ink px-4 text-sm font-medium text-paper hover:opacity-90"
            >
              Start syncing
              <ArrowRightIcon className="size-3.5" strokeWidth={2} />
            </button>
          </div>
        </div>
      ) : (
        <div>
          <Header
            connector={connector}
            title={done ? `${connector.name} is connected` : `Connecting ${connector.name}`}
          />
          <div className="px-6 py-6">
            <div className="flex items-center justify-between text-[13px]">
              <span className={cn(done ? "text-ink" : "shimmer-text")}>
                {done
                  ? "Reading history in the background"
                  : "Checking permissions and starting the first sync"}
              </span>
              <span className="font-mono text-[11px] text-ink-3 tabular-nums">
                {Math.round(progress * 100)}%
              </span>
            </div>
            <Progress value={progress * 100} className="mt-3 h-1.5 bg-rule [&>div]:bg-ink" />
            <ul className="mt-5 space-y-2 font-mono text-[11px] text-ink-3">
              <Line done={t > 400}>
                Permissions mapped to{" "}
                {connector.name === "Slack" ? "channel members" : "people and groups"}
              </Line>
              <Line done={t > 1300}>
                {Math.round(total * progress).toLocaleString("en-US")} of{" "}
                {total.toLocaleString("en-US")} {connector.unit} read
              </Line>
              <Line done={done}>Newest first, so today’s questions work within minutes</Line>
            </ul>
            <p className="mt-5 text-[13px] leading-relaxed text-ink-2">
              You can close this. Luno keeps reading and answers from what it has so far; a full
              history takes up to a few hours.
            </p>
          </div>
          <div className="flex justify-end border-t border-rule bg-paper px-6 py-3">
            <button
              type="button"
              disabled={pending}
              onClick={onClose}
              className="inline-flex h-9 items-center rounded-md bg-ink px-4 text-sm font-medium text-paper hover:opacity-90 disabled:opacity-60"
            >
              {done ? "Done" : "Continue in the background"}
            </button>
          </div>
        </div>
      )}
    </>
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

function Consent({
  connector,
  workspaceName,
  userEmail,
  onCancel,
  onAllow,
}: {
  connector: Connector
  workspaceName: string
  userEmail: string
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
            className="h-10 rounded-md bg-slack text-sm font-semibold text-white hover:opacity-90"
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
              className="h-9 rounded-full bg-google px-6 text-sm font-medium text-white hover:opacity-90"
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
            className="h-8 min-w-24 bg-microsoft px-4 text-sm text-white hover:opacity-90"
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
          className="h-10 rounded-md bg-ink text-sm font-medium text-paper hover:opacity-90"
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
