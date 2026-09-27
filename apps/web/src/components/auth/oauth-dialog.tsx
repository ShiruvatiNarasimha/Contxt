"use client"

// A simulated identity-provider sign-in: account chooser, then the consent screen,
// then back to Muse. Nothing leaves the browser and no password is ever asked for;
// the real product hands this to WorkOS AuthKit.
import { ArrowLeftIcon, CircleUserRoundIcon, InfoIcon, UserPlusIcon } from "lucide-react"
import { useState } from "react"

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

import { GoogleG, MicrosoftLogo } from "../app/common/logos"
import { MuseMark } from "../app/common/person"

export type Identity = { name: string; email: string }

type Step = "choose" | "another" | "consent" | "signing"

const suggested: Identity = { name: "Tom Becker", email: "tom@halcyon.io" }

function Circle({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-google text-[15px] font-medium text-white",
        className,
      )}
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  )
}

export function OAuthDialog({
  provider,
  onClose,
  onComplete,
}: {
  provider: "google" | "microsoft" | null
  onClose: () => void
  onComplete: (identity: Identity) => void
}) {
  const [step, setStep] = useState<Step>("choose")
  const [identity, setIdentity] = useState<Identity>(suggested)
  const [draft, setDraft] = useState({ name: "", email: "" })
  const [error, setError] = useState("")

  const close = () => {
    onClose()
    setStep("choose")
    setError("")
  }

  const pick = (who: Identity) => {
    setIdentity(who)
    setStep("consent")
  }

  const submitAnother = (event: React.FormEvent) => {
    event.preventDefault()
    const name = draft.name.trim()
    const email = draft.email.trim()
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Enter your name and a valid email address.")
      return
    }
    setError("")
    pick({ name, email })
  }

  const accept = () => {
    setStep("signing")
    window.setTimeout(() => onComplete(identity), 900)
  }

  const google = provider === "google"

  return (
    <Dialog open={provider !== null} onOpenChange={(open) => (!open ? close() : null)}>
      <DialogContent
        showCloseButton={step !== "signing"}
        className={cn(
          "gap-0 overflow-hidden border-rule bg-paper-raised p-0 text-ink sm:max-w-[740px]",
          !google && "sm:max-w-[440px]",
        )}
      >
        <DialogTitle className="sr-only">
          Sign in with {google ? "Google" : "Microsoft"}
        </DialogTitle>
        <DialogDescription className="sr-only">
          Choose an account to continue to Muse. This is a simulated sign-in.
        </DialogDescription>

        {google ? (
          <GoogleFrame>
            {step === "choose" ? (
              <TwoCol
                title="Choose an account"
                subtitle={
                  <>
                    to continue to <span className="font-medium text-google">Muse</span>
                  </>
                }
              >
                <ul className="divide-y divide-rule border-y border-rule">
                  <li>
                    <button
                      type="button"
                      onClick={() => pick(suggested)}
                      className="flex w-full items-center gap-3 px-2 py-3 text-left transition-colors hover:bg-paper-sunken"
                    >
                      <Circle name={suggested.name} />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">{suggested.name}</span>
                        <span className="block truncate text-[13px] text-ink-3">
                          {suggested.email}
                        </span>
                      </span>
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => setStep("another")}
                      className="flex w-full items-center gap-3 px-2 py-3 text-left text-sm transition-colors hover:bg-paper-sunken"
                    >
                      <span className="inline-flex size-9 items-center justify-center rounded-full text-ink-2">
                        <CircleUserRoundIcon className="size-6" strokeWidth={1.5} />
                      </span>
                      Use another account
                    </button>
                  </li>
                </ul>
                <p className="mt-6 text-xs leading-relaxed text-ink-3">
                  To continue, Google will share your name, email address and profile picture with
                  Muse. Muse’s privacy policy and terms of service say how it uses them.
                </p>
              </TwoCol>
            ) : step === "another" ? (
              <TwoCol
                title="Use another account"
                subtitle={
                  <>
                    to continue to <span className="font-medium text-google">Muse</span>
                  </>
                }
              >
                <AnotherAccount
                  draft={draft}
                  setDraft={setDraft}
                  error={error}
                  onSubmit={submitAnother}
                  onBack={() => setStep("choose")}
                  accent="google"
                />
              </TwoCol>
            ) : step === "consent" ? (
              <TwoCol
                title="Muse wants to access your Google Account"
                subtitle={<AccountChip identity={identity} />}
              >
                <p className="text-sm text-ink-2">This will allow Muse to:</p>
                <ul className="mt-3 space-y-3 text-sm">
                  {[
                    "See your name and profile picture",
                    "See your primary Google Account email address",
                    "Associate you with your personal info on Google",
                  ].map((line) => (
                    <li key={line} className="flex items-start gap-3">
                      <CircleUserRoundIcon
                        aria-hidden
                        className="mt-0.5 size-4 shrink-0 text-google"
                        strokeWidth={1.75}
                      />
                      {line}
                    </li>
                  ))}
                </ul>
                <p className="mt-5 text-sm font-medium">Make sure you trust Muse</p>
                <p className="mt-1 text-xs leading-relaxed text-ink-3">
                  You may be sharing sensitive info with this site or app. Muse asks for Gmail,
                  Drive and Calendar separately, only when you connect them.
                </p>
                <div className="mt-6 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={close}
                    className="h-9 rounded-full px-5 text-sm font-medium text-google hover:bg-google/8"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={accept}
                    className="h-9 rounded-full bg-google px-6 text-sm font-medium text-white hover:opacity-90"
                  >
                    Continue
                  </button>
                </div>
              </TwoCol>
            ) : (
              <Signing identity={identity} />
            )}
          </GoogleFrame>
        ) : (
          <MicrosoftFrame>
            {step === "choose" ? (
              <>
                <h2 className="text-2xl font-semibold">Pick an account</h2>
                <p className="mt-1 text-sm text-ink-3">to continue to Muse</p>
                <ul className="mt-5 divide-y divide-rule border-y border-rule">
                  <li>
                    <button
                      type="button"
                      onClick={() => pick(suggested)}
                      className="flex w-full items-center gap-3 px-1 py-3 text-left transition-colors hover:bg-paper-sunken"
                    >
                      <span className="inline-flex size-9 items-center justify-center rounded-full bg-paper-sunken text-ink-2">
                        <CircleUserRoundIcon className="size-6" strokeWidth={1.25} />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm">{suggested.name}</span>
                        <span className="block truncate text-[13px] text-ink-3">
                          {suggested.email}
                        </span>
                      </span>
                      <span className="ml-auto text-xs text-ink-3">Signed in</span>
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => setStep("another")}
                      className="flex w-full items-center gap-3 px-1 py-3 text-left text-sm transition-colors hover:bg-paper-sunken"
                    >
                      <span className="inline-flex size-9 items-center justify-center rounded-full bg-paper-sunken text-ink-2">
                        <UserPlusIcon className="size-4" strokeWidth={1.5} />
                      </span>
                      Use another account
                    </button>
                  </li>
                </ul>
              </>
            ) : step === "another" ? (
              <>
                <h2 className="text-2xl font-semibold">Sign in</h2>
                <p className="mt-1 text-sm text-ink-3">to continue to Muse</p>
                <div className="mt-5">
                  <AnotherAccount
                    draft={draft}
                    setDraft={setDraft}
                    error={error}
                    onSubmit={submitAnother}
                    onBack={() => setStep("choose")}
                    accent="microsoft"
                  />
                </div>
              </>
            ) : step === "consent" ? (
              <>
                <p className="text-sm text-ink-3">{identity.email}</p>
                <h2 className="mt-2 text-2xl font-semibold">Permissions requested</h2>
                <div className="mt-4 flex items-center gap-3">
                  <MuseMark size="lg" />
                  <div>
                    <p className="text-sm font-semibold">Muse</p>
                    <p className="text-xs text-ink-3">muse.so</p>
                  </div>
                </div>
                <p className="mt-5 text-sm">This app would like to:</p>
                <ul className="mt-2 space-y-2 text-sm text-ink-2">
                  <li className="flex gap-2">
                    <span aria-hidden>✓</span> Sign you in and read your profile
                  </li>
                  <li className="flex gap-2">
                    <span aria-hidden>✓</span> Maintain access to data you have given it access to
                  </li>
                </ul>
                <p className="mt-4 flex gap-2 text-xs leading-relaxed text-ink-3">
                  <InfoIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.75} />
                  Teams, Outlook and SharePoint ask for their own permissions later, when an admin
                  connects them.
                </p>
                <div className="mt-6 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={close}
                    className="h-8 min-w-24 bg-paper-sunken px-4 text-sm hover:bg-rule"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={accept}
                    className="h-8 min-w-24 bg-microsoft px-4 text-sm text-white hover:opacity-90"
                  >
                    Accept
                  </button>
                </div>
              </>
            ) : (
              <Signing identity={identity} />
            )}
          </MicrosoftFrame>
        )}
      </DialogContent>
    </Dialog>
  )
}

function GoogleFrame({ children }: { children: React.ReactNode }) {
  return (
    <div>
      <div className="flex items-center gap-2 border-b border-rule px-6 py-3 text-[13px] text-ink-2">
        <GoogleG className="size-4" />
        Sign in with Google
      </div>
      <div className="px-6 py-8 sm:px-10">{children}</div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule px-6 py-2.5 text-xs text-ink-3">
        <span>English (United States)</span>
        <span className="flex gap-4">
          <span>Help</span>
          <span>Privacy</span>
          <span>Terms</span>
        </span>
      </div>
    </div>
  )
}

function MicrosoftFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="px-9 py-9">
      <div className="mb-5 flex items-center gap-2 text-[15px] font-semibold text-ink-2">
        <MicrosoftLogo className="size-5" />
        Microsoft
      </div>
      {children}
    </div>
  )
}

function TwoCol({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="grid grid-cols-1 gap-8 sm:grid-cols-2">
      <div>
        <h2 className="text-[1.75rem] leading-tight font-normal tracking-[-0.01em]">{title}</h2>
        <div className="mt-3 text-[15px] text-ink-2">{subtitle}</div>
      </div>
      <div>{children}</div>
    </div>
  )
}

function AccountChip({ identity }: { identity: Identity }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-rule py-1 pr-3 pl-1 text-[13px]">
      <Circle name={identity.name} className="size-6 text-xs" />
      {identity.email}
    </span>
  )
}

function AnotherAccount({
  draft,
  setDraft,
  error,
  onSubmit,
  onBack,
  accent,
}: {
  draft: { name: string; email: string }
  setDraft: (d: { name: string; email: string }) => void
  error: string
  onSubmit: (e: React.FormEvent) => void
  onBack: () => void
  accent: "google" | "microsoft"
}) {
  const field =
    "h-11 w-full rounded-md border border-rule-strong bg-paper-raised px-3 text-sm outline-none focus:border-transparent focus:ring-2"
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-3">
      <label className="grid gap-1.5 text-[13px] text-ink-2">
        Full name
        <input
          autoFocus
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          autoComplete="name"
          className={cn(field, accent === "google" ? "focus:ring-google" : "focus:ring-microsoft")}
        />
      </label>
      <label className="grid gap-1.5 text-[13px] text-ink-2">
        Email
        <input
          type="email"
          value={draft.email}
          onChange={(e) => setDraft({ ...draft, email: e.target.value })}
          autoComplete="email"
          className={cn(field, accent === "google" ? "focus:ring-google" : "focus:ring-microsoft")}
        />
      </label>
      {error ? (
        <p role="alert" className="text-[13px] text-destructive">
          {error}
        </p>
      ) : null}
      <div className="mt-2 flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm text-ink-3 hover:text-ink"
        >
          <ArrowLeftIcon className="size-3.5" strokeWidth={2} />
          Back
        </button>
        <button
          type="submit"
          className={cn(
            "h-9 px-6 text-sm font-medium text-white hover:opacity-90",
            accent === "google" ? "rounded-full bg-google" : "bg-microsoft",
          )}
        >
          Next
        </button>
      </div>
    </form>
  )
}

function Signing({ identity }: { identity: Identity }) {
  return (
    <div role="status" className="flex flex-col items-center py-10 text-center">
      <MuseMark size="lg" />
      <p className="mt-5 font-serif text-2xl tracking-[-0.01em]">Signing you in to Muse</p>
      <p className="mt-2 text-sm text-ink-3">{identity.email}</p>
      <span
        aria-hidden
        className="mt-6 size-5 animate-spin rounded-full border-2 border-rule-strong border-t-ink"
      />
    </div>
  )
}
