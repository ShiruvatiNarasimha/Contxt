"use client"

import { ArrowLeftIcon, ArrowRightIcon, KeyRoundIcon, MailIcon } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"

import { signIn } from "@/lib/demo/server-actions"
import { cn } from "@/lib/utils"

import { GoogleG, MicrosoftLogo } from "../app/common/logos"
import { OAuthDialog, type Identity } from "./oauth-dialog"

type Stage = "start" | "email-sent" | "sso"

const copy = {
  signup: {
    title: "Create your Luno account",
    lead: "Connect your tools in a few minutes. Useful answers start within the hour.",
    switchText: "Already have an account?",
    switchLink: "Sign in",
    switchHref: "/signin",
  },
  signin: {
    title: "Welcome back",
    lead: "Sign in to your company’s shared memory.",
    switchText: "New to Luno?",
    switchLink: "Create an account",
    switchHref: "/signup",
  },
}

function nameFromEmail(email: string) {
  const local = email.split("@")[0] ?? "there"
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ")
}

export function AuthPanel({ mode, next }: { mode: "signin" | "signup"; next?: string }) {
  const router = useRouter()
  const [provider, setProvider] = useState<"google" | "microsoft" | null>(null)
  const [stage, setStage] = useState<Stage>("start")
  const [email, setEmail] = useState("")
  const [ssoEmail, setSsoEmail] = useState("")
  const [ssoMessage, setSsoMessage] = useState("")
  const [error, setError] = useState("")
  const [pending, startTransition] = useTransition()
  const t = copy[mode]

  const complete = (identity: Identity, via: "google" | "microsoft" | "email") => {
    setError("")
    startTransition(async () => {
      const result = await signIn({ ...identity, provider: via })
      if ("error" in result) {
        setProvider(null)
        setError(result.error)
        return
      }
      router.push(next && result.next !== "/onboarding" ? next : result.next)
    })
  }

  const sendLink = (event: React.FormEvent) => {
    event.preventDefault()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter a work email we can send a link to.")
      return
    }
    setError("")
    setStage("email-sent")
  }

  const trySso = (event: React.FormEvent) => {
    event.preventDefault()
    const domain = ssoEmail.split("@")[1]?.trim()
    if (!domain) {
      setSsoMessage("Enter your work email.")
      return
    }
    setSsoMessage(
      `Single sign-on isn’t set up for ${domain} yet. An admin can turn it on in Settings → Security. Until then, continue with Google or Microsoft.`,
    )
  }

  if (stage === "email-sent") {
    return (
      <div className="motion-safe:animate-rise-in">
        <span className="inline-flex size-11 items-center justify-center rounded-lg border border-rule bg-paper-raised">
          <MailIcon className="size-5 text-ink-2" strokeWidth={1.75} />
        </span>
        <h1 className="mt-6 font-serif text-[2.25rem] leading-[1.05] tracking-[-0.02em]">
          Check your email
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          We sent a sign-in link to <span className="font-medium text-ink">{email}</span>. It
          expires in 15 minutes.
        </p>
        <button
          type="button"
          disabled={pending}
          onClick={() => complete({ name: nameFromEmail(email), email: email.trim() }, "email")}
          className="mt-8 inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-ink text-[15px] font-medium text-paper transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {pending ? "Signing you in…" : "Open the sign-in link"}
          {!pending ? <ArrowRightIcon className="size-4" strokeWidth={2} /> : null}
        </button>
        <p className="mt-2 text-center font-mono text-[11px] text-ink-3">
          Prototype: this stands in for the email.
        </p>
        <button
          type="button"
          onClick={() => setStage("start")}
          className="mt-6 inline-flex items-center gap-1.5 text-sm text-ink-3 hover:text-ink"
        >
          <ArrowLeftIcon className="size-3.5" strokeWidth={2} />
          Use a different email
        </button>
      </div>
    )
  }

  return (
    <div className="motion-safe:animate-rise-in">
      <h1 className="font-serif text-[2.25rem] leading-[1.05] tracking-[-0.02em] sm:text-[2.5rem]">
        {t.title}
      </h1>
      <p className="mt-3 text-[15px] leading-relaxed text-ink-2">{t.lead}</p>

      {stage === "sso" ? (
        <form onSubmit={trySso} className="mt-8 grid gap-3" noValidate>
          <label htmlFor="sso-email" className="text-sm font-medium">
            Work email
          </label>
          <input
            id="sso-email"
            type="email"
            autoFocus
            autoComplete="email"
            value={ssoEmail}
            onChange={(e) => setSsoEmail(e.target.value)}
            placeholder="you@company.com"
            className="h-11 rounded-md border border-ink-3/60 bg-paper-raised px-3.5 text-[15px] outline-none focus-visible:border-ink"
            aria-describedby={ssoMessage ? "sso-message" : undefined}
          />
          <button
            type="submit"
            className="h-11 rounded-md bg-ink text-[15px] font-medium text-paper hover:opacity-90"
          >
            Continue with SSO
          </button>
          {ssoMessage ? (
            <p
              id="sso-message"
              aria-live="polite"
              className="rounded-md border border-rule bg-paper-sunken px-3 py-2.5 text-[13px] leading-relaxed text-ink-2"
            >
              {ssoMessage}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => {
              setStage("start")
              setSsoMessage("")
            }}
            className="mt-2 inline-flex items-center gap-1.5 text-sm text-ink-3 hover:text-ink"
          >
            <ArrowLeftIcon className="size-3.5" strokeWidth={2} />
            Other ways to sign in
          </button>
        </form>
      ) : (
        <>
          <div className="mt-8 grid gap-3">
            <ProviderButton onClick={() => setProvider("google")} disabled={pending}>
              <GoogleG className="size-[18px]" />
              Continue with Google
            </ProviderButton>
            <ProviderButton onClick={() => setProvider("microsoft")} disabled={pending}>
              <MicrosoftLogo className="size-4" />
              Continue with Microsoft
            </ProviderButton>
          </div>

          <div
            className="my-6 flex items-center gap-3 font-mono text-[11px] tracking-[0.08em] text-ink-3 uppercase"
            aria-hidden
          >
            <span className="h-px flex-1 bg-rule" />
            or
            <span className="h-px flex-1 bg-rule" />
          </div>

          <form onSubmit={sendLink} noValidate className="grid gap-3">
            <label htmlFor="auth-email" className="text-sm font-medium">
              Work email
            </label>
            <input
              id="auth-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "auth-error" : undefined}
              className="h-11 rounded-md border border-ink-3/60 bg-paper-raised px-3.5 text-[15px] outline-none focus-visible:border-ink"
            />
            <button
              type="submit"
              disabled={pending}
              className="h-11 rounded-md bg-ink text-[15px] font-medium text-paper transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              Continue with email
            </button>
            {error ? (
              <p id="auth-error" role="alert" className="text-[13px] text-destructive">
                {error}
              </p>
            ) : null}
          </form>

          <button
            type="button"
            onClick={() => setStage("sso")}
            className="mt-4 inline-flex items-center gap-2 text-sm text-ink-2 hover:text-ink"
          >
            <KeyRoundIcon className="size-3.5" strokeWidth={1.75} />
            Use single sign-on (SSO)
          </button>
        </>
      )}

      <p className="mt-10 text-sm text-ink-2">
        {t.switchText}{" "}
        <Link
          href={t.switchHref}
          className="font-medium text-ink underline decoration-rule-strong underline-offset-4 hover:decoration-signal"
        >
          {t.switchLink}
        </Link>
      </p>
      <p className="mt-3 max-w-[36ch] text-xs leading-relaxed text-ink-3">
        By continuing you agree to Luno’s Terms and acknowledge its Privacy Policy. Luno never
        trains models on your data.
      </p>

      <OAuthDialog
        provider={provider}
        onClose={() => setProvider(null)}
        onComplete={(identity) => complete(identity, provider ?? "google")}
      />
    </div>
  )
}

function ProviderButton({ className, ...props }: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-11 w-full items-center justify-center gap-2.5 rounded-md border border-rule-strong bg-paper-raised text-[15px] font-medium text-ink",
        "transition-[border-color,transform] duration-150 hover:border-ink-3 active:scale-[0.99] disabled:opacity-60",
        className,
      )}
      {...props}
    />
  )
}
