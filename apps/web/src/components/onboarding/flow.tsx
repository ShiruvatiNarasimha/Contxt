"use client"

// First run: about you → workspace → privacy → connect tools → invite → Luno reads.
// Nothing exists until the privacy step: leaving it creates the workspace with its
// exclusions, so they apply before any tool is read. From there every step is real —
// tools connect and sync, invitations are sent, and the last step shows the sync.
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, LockIcon, PlusIcon, XIcon } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { toast } from "sonner"

import { ConnectDialog } from "@/components/app/connections/connect-dialog"
import { LogoTile } from "@/components/app/common/logos"
import { Switch } from "@/components/ui/switch"
import { signOut } from "@/lib/auth/actions"
import { connectTools } from "@/lib/connections/actions"
import { stateOf, type ConnectionState } from "@/lib/connections/status"
import { usePolledConnections } from "@/lib/connections/use-polled-connections"
import { firstName } from "@/lib/demo/people"
import { connectorById, halcyonTools, type Connector, type ConnectorId } from "@/lib/demo/providers"
import { cn } from "@/lib/utils"
import { createWorkspace, finishOnboarding, inviteMembers } from "@/lib/workspaces/actions"
import { parseExclusion, type Exclusion } from "@/lib/workspaces/exclusions"
import { slugify } from "@/lib/workspaces/slug"

import { Reading } from "./reading"

const STEPS = [
  { key: "you", title: "About you" },
  { key: "workspace", title: "Your workspace" },
  { key: "privacy", title: "Privacy" },
  { key: "connect", title: "Connect tools" },
  { key: "invite", title: "Invite your team" },
  { key: "reading", title: "Luno reads" },
] as const

type StepKey = (typeof STEPS)[number]["key"]

/** Steps that shape the workspace itself; they close once it exists. */
const BEFORE_CREATE: StepKey[] = ["you", "workspace", "privacy"]

const USES = [
  "Find answers across tools",
  "Prep for customer calls",
  "Keep track of decisions",
  "Draft the follow-up",
  "Onboard new hires",
  "Keep docs current",
]

const PUBLIC_DOMAINS = [
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "hotmail.com",
  "yahoo.com",
  "icloud.com",
  "live.com",
  "proton.me",
]

const EXTRA_TOOLS: ConnectorId[] = [
  "jira",
  "outlook",
  "sharepoint",
  "confluence",
  "salesforce",
  "zoom",
]

/** The sample company’s sensitive places, offered as switches (on = never read). */
const SAMPLE_EXCLUSIONS: (Exclusion & { detail: string; on: boolean })[] = [
  {
    provider: "slack",
    kind: "channel",
    external_id: "#people-ops",
    label: "#people-ops",
    detail: "Slack · private channel",
    on: true,
  },
  {
    provider: "google",
    kind: "folder",
    external_id: "Drive › Legal",
    label: "Drive › Legal",
    detail: "Google Drive · shared drive",
    on: true,
  },
  {
    provider: "slack",
    kind: "channel",
    external_id: "#leadership",
    label: "#leadership",
    detail: "Slack · private channel",
    on: false,
  },
]

function companyFrom(email: string) {
  const domain = email.split("@")[1]?.toLowerCase() ?? ""
  if (!domain || PUBLIC_DOMAINS.includes(domain)) return "Halcyon"
  const name = domain.split(".")[0]
  return name.charAt(0).toUpperCase() + name.slice(1)
}

/** People without a company address (or from Halcyon itself) most likely want to look around first. */
function startsWithSample(email: string) {
  const domain = email.split("@")[1]?.toLowerCase() ?? ""
  return !domain || PUBLIC_DOMAINS.includes(domain) || domain === "halcyon.io"
}

export type ResumeWorkspace = { slug: string; name: string; sampleData: boolean }

export function OnboardingFlow({
  user,
  resume,
}: {
  user: { name: string; email: string }
  /** A workspace created earlier in this setup that isn’t finished yet. */
  resume: ResumeWorkspace | null
}) {
  const router = useRouter()
  const [step, setStep] = useState<StepKey>(resume ? "connect" : "you")
  const [name, setName] = useState(user.name)
  const [role, setRole] = useState(user.email.toLowerCase() === "tom@halcyon.io" ? "COO" : "")
  const [uses, setUses] = useState<string[]>([
    "Find answers across tools",
    "Prep for customer calls",
  ])
  const [company, setCompany] = useState(() => resume?.name ?? companyFrom(user.email))
  const [size, setSize] = useState("101–500")
  const [region, setRegion] = useState<"us" | "eu">("us")
  const [sampleData, setSampleData] = useState(() =>
    resume ? resume.sampleData : startsWithSample(user.email),
  )
  const [slug, setSlug] = useState<string | null>(resume?.slug ?? null)
  const [connecting, setConnecting] = useState<Connector | null>(null)
  const [switches, setSwitches] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(SAMPLE_EXCLUSIONS.map((x) => [x.external_id, x.on])),
  )
  const [extraExclusions, setExtraExclusions] = useState<Exclusion[]>([])
  const [exclusionDraft, setExclusionDraft] = useState("")
  const [exclusionError, setExclusionError] = useState<string | null>(null)
  const [inviteEmails, setInviteEmails] = useState<string[]>([])
  const [inviteDraft, setInviteDraft] = useState("")
  const [pending, startTransition] = useTransition()
  const { list, refresh } = usePolledConnections(slug)

  const connections = list?.connections ?? []
  const connectionOf = (id: ConnectorId) => connections.find((c) => c.provider === id)
  const stateFor = (id: ConnectorId): ConnectionState | null => {
    const c = connectionOf(id)
    return c ? stateOf(c) : null
  }
  const available = new Set(list?.available ?? [])
  const recommended = halcyonTools.filter((id) => available.has(id))
  const missing = recommended.filter((id) => !connectionOf(id))

  const index = STEPS.findIndex((s) => s.key === step)
  const go = (key: StepKey) => setStep(key)
  const next = () => setStep(STEPS[Math.min(STEPS.length - 1, index + 1)].key)
  const back = () => setStep(STEPS[Math.max(0, index - 1)].key)
  const locked = (key: StepKey) => slug !== null && BEFORE_CREATE.includes(key)

  const exclusions = (): Exclusion[] =>
    sampleData
      ? [
          ...SAMPLE_EXCLUSIONS.filter((x) => switches[x.external_id]).map(
            ({ provider, kind, external_id, label }) => ({ provider, kind, external_id, label }),
          ),
          ...extraExclusions,
        ]
      : []

  const create = () =>
    startTransition(async () => {
      const result = await createWorkspace({
        name: company,
        region,
        size,
        title: role,
        uses,
        sampleData,
        profileName: name.trim() !== user.name ? name.trim() : undefined,
        exclusions: exclusions(),
      })
      if ("error" in result) {
        toast.error(result.error)
        return
      }
      setSlug(result.slug)
      // A reload resumes here instead of starting over.
      window.history.replaceState(null, "", `/onboarding?workspace=${result.slug}`)
      setStep("connect")
    })

  const connectAll = () => {
    if (!slug || !missing.length) return
    startTransition(async () => {
      const result = await connectTools({ slug, providers: missing })
      if (result.connected.length) {
        toast.success(`Connected ${result.connected.length} tools`, {
          description: "Luno is reading them now, newest first.",
        })
      }
      if (result.failed.length) toast.error(result.failed[0].error)
      refresh()
    })
  }

  const invite = () => {
    if (!slug) return
    if (!inviteEmails.length) {
      next()
      return
    }
    startTransition(async () => {
      const result = await inviteMembers({ slug, emails: inviteEmails, role: "member" })
      if ("error" in result) {
        toast.error(result.error)
        return
      }
      const sent = result.invited.length
      toast.success(
        sent ? `Invited ${sent} ${sent === 1 ? "person" : "people"}` : "Invitations up to date",
        {
          description: result.emailsSent
            ? "They’ll get an email with a link to join."
            : "They join when they sign in with that address.",
        },
      )
      next()
    })
  }

  const finish = (firstQuestion?: string) => {
    if (!slug) return
    startTransition(async () => {
      const result = await finishOnboarding({ slug, question: firstQuestion })
      if ("error" in result) {
        toast.error(result.error)
        return
      }
      router.push(result.next)
    })
  }

  return (
    <div className="min-h-dvh bg-background">
      <header className="sticky top-0 z-20 border-b border-rule bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between gap-4 px-5 sm:px-8">
          <Link href="/" className="font-serif text-[1.5rem] leading-none tracking-[-0.025em]">
            Luno
          </Link>
          <p className="font-mono text-[11px] tracking-[0.06em] text-ink-3 uppercase">
            Step {index + 1} of {STEPS.length} · {STEPS[index].title}
          </p>
          <form action={signOut}>
            <button type="submit" className="text-[13px] text-ink-3 hover:text-ink">
              {user.email} · Sign out
            </button>
          </form>
        </div>
        <div className="h-0.5 bg-rule">
          <div
            className="h-full bg-ink transition-[width] duration-500 ease-out"
            style={{ width: `${((index + 1) / STEPS.length) * 100}%` }}
          />
        </div>
      </header>

      <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-10 px-5 py-10 sm:px-8 lg:grid-cols-[220px_minmax(0,1fr)] lg:py-14">
        <nav aria-label="Setup steps" className="hidden lg:block">
          <ol className="space-y-1">
            {STEPS.map((s, i) => {
              const done = i < index
              const current = i === index
              return (
                <li key={s.key}>
                  <button
                    type="button"
                    disabled={i > index || step === "reading" || locked(s.key)}
                    onClick={() => go(s.key)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-md px-2 py-2 text-left text-sm transition-colors",
                      current
                        ? "bg-paper-raised text-ink shadow-[inset_0_0_0_1px_var(--rule)]"
                        : "text-ink-3",
                      done && "text-ink-2 hover:text-ink",
                    )}
                  >
                    <span
                      className={cn(
                        "inline-flex size-5 shrink-0 items-center justify-center rounded-full border font-mono text-[10px]",
                        done
                          ? "border-ink bg-ink text-paper"
                          : current
                            ? "border-ink text-ink"
                            : "border-rule-strong",
                      )}
                    >
                      {done ? <CheckIcon className="size-3" strokeWidth={3} /> : i + 1}
                    </span>
                    {s.title}
                  </button>
                </li>
              )
            })}
          </ol>
        </nav>

        <main className="min-w-0">
          {step === "you" ? (
            <Step
              title={`Welcome, ${firstName(name) || "there"}.`}
              lead="Two questions so Luno knows who it’s working for. It uses your role to decide what’s worth interrupting you about."
            >
              <Field label="Your name">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputClass}
                  autoComplete="name"
                />
              </Field>
              <Field label="Your role" hint="Your title as your team would say it.">
                <input
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="e.g. COO, Engineering lead"
                  className={inputClass}
                />
              </Field>
              <Field label="What should Luno help with first?">
                <div className="flex flex-wrap gap-2">
                  {USES.map((u) => {
                    const on = uses.includes(u)
                    return (
                      <button
                        key={u}
                        type="button"
                        aria-pressed={on}
                        onClick={() =>
                          setUses((list) => (on ? list.filter((x) => x !== u) : [...list, u]))
                        }
                        className={cn(
                          "inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] transition-colors",
                          on
                            ? "border-ink bg-ink text-paper"
                            : "border-rule-strong bg-paper-raised text-ink-2 hover:border-ink-3",
                        )}
                      >
                        {on ? <CheckIcon className="size-3.5" strokeWidth={2.5} /> : null}
                        {u}
                      </button>
                    )
                  })}
                </div>
              </Field>
              <Nav onNext={next} nextDisabled={!name.trim()} />
            </Step>
          ) : step === "workspace" ? (
            <Step
              title="Create your workspace"
              lead="One workspace for your company. Everyone you invite joins it; each person only ever sees what their own access allows."
            >
              <Field
                label="What Luno reads"
                hint="A sample workspace never touches your tools. You can create a workspace for your own later."
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {(
                    [
                      {
                        sample: false,
                        title: "Your company’s tools",
                        detail:
                          "Slack, Google Workspace, Linear and more, with the access they already have",
                      },
                      {
                        sample: true,
                        title: "A sample company",
                        detail:
                          "Halcyon, a 124-person fintech, so you can try every part of Luno first",
                      },
                    ] as const
                  ).map((option) => (
                    <button
                      key={option.title}
                      type="button"
                      aria-pressed={sampleData === option.sample}
                      onClick={() => {
                        setSampleData(option.sample)
                        if (option.sample && !company.trim()) setCompany("Halcyon")
                      }}
                      className={cn(
                        "rounded-lg border bg-paper-raised p-4 text-left transition-colors",
                        sampleData === option.sample
                          ? "border-ink shadow-[inset_0_0_0_1px_var(--ink)]"
                          : "border-rule-strong hover:border-ink-3",
                      )}
                    >
                      <span className="flex items-center justify-between text-sm font-medium">
                        {option.title}
                        {sampleData === option.sample ? (
                          <CheckIcon className="size-4" strokeWidth={2.5} />
                        ) : null}
                      </span>
                      <span className="mt-1 block text-[13px] leading-snug text-ink-3">
                        {option.detail}
                      </span>
                    </button>
                  ))}
                </div>
              </Field>
              <Field label="Company name">
                <input
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  className={inputClass}
                  autoComplete="organization"
                />
              </Field>
              <Field label="Workspace address">
                <div className="flex h-11 items-center rounded-md border border-rule-strong bg-paper-sunken px-3.5 font-mono text-[13px] text-ink-3">
                  luno.so/<span className="text-ink">{slugify(company || "workspace")}</span>
                </div>
              </Field>
              <Field label="Team size">
                <div className="inline-flex flex-wrap rounded-md border border-rule-strong bg-paper-raised p-0.5">
                  {["1–20", "21–100", "101–500", "500+"].map((s) => (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={size === s}
                      onClick={() => setSize(s)}
                      className={cn(
                        "h-9 rounded-[5px] px-4 text-[13px] tabular-nums transition-colors",
                        size === s ? "bg-ink text-paper" : "text-ink-2 hover:text-ink",
                      )}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </Field>
              <Field
                label="Where your data lives"
                hint="Chosen once. Everything Luno stores for you stays in this region."
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {(
                    [
                      { id: "us", title: "United States", detail: "AWS us-east-1 · Virginia" },
                      { id: "eu", title: "European Union", detail: "AWS eu-central-1 · Frankfurt" },
                    ] as const
                  ).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      aria-pressed={region === r.id}
                      onClick={() => setRegion(r.id)}
                      className={cn(
                        "rounded-lg border bg-paper-raised p-4 text-left transition-colors",
                        region === r.id
                          ? "border-ink shadow-[inset_0_0_0_1px_var(--ink)]"
                          : "border-rule-strong hover:border-ink-3",
                      )}
                    >
                      <span className="flex items-center justify-between text-sm font-medium">
                        {r.title}
                        {region === r.id ? (
                          <CheckIcon className="size-4" strokeWidth={2.5} />
                        ) : null}
                      </span>
                      <span className="mt-1 block font-mono text-[11px] text-ink-3">
                        {r.detail}
                      </span>
                    </button>
                  ))}
                </div>
              </Field>
              <Nav onBack={back} onNext={next} nextDisabled={company.trim().length < 2} />
            </Step>
          ) : step === "privacy" ? (
            <Step
              title="Decide what Luno never reads"
              lead="Exclusions apply before anything is fetched, and again at search time. You can change them later in Settings → Privacy."
            >
              {sampleData ? (
                <ul className="divide-y divide-rule rounded-lg border border-rule bg-paper-raised">
                  {SAMPLE_EXCLUSIONS.map((x) => (
                    <ToggleRow
                      key={x.external_id}
                      title={x.label}
                      detail={x.detail}
                      checked={switches[x.external_id]}
                      onChange={(v) => setSwitches((m) => ({ ...m, [x.external_id]: v }))}
                    />
                  ))}
                  {extraExclusions.map((x) => (
                    <li
                      key={x.external_id}
                      className="flex items-center justify-between gap-3 px-4 py-3"
                    >
                      <span className="min-w-0 text-sm break-words">{x.label}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${x.label}`}
                        onClick={() =>
                          setExtraExclusions((l) =>
                            l.filter((y) => y.external_id !== x.external_id),
                          )
                        }
                        className="text-ink-3 hover:text-ink"
                      >
                        <XIcon className="size-4" />
                      </button>
                    </li>
                  ))}
                  <li className="px-4 py-3">
                    <form
                      className="flex gap-2"
                      onSubmit={(e) => {
                        e.preventDefault()
                        if (!exclusionDraft.trim()) return
                        const parsed = parseExclusion(exclusionDraft)
                        if (!parsed) {
                          setExclusionError("Name a channel like #hr or a folder like Drive › HR.")
                          return
                        }
                        setExclusionError(null)
                        setExtraExclusions((l) =>
                          l.some((y) => y.external_id === parsed.external_id) ? l : [...l, parsed],
                        )
                        setExclusionDraft("")
                      }}
                    >
                      <input
                        value={exclusionDraft}
                        onChange={(e) => setExclusionDraft(e.target.value)}
                        placeholder="Leave out a channel (#hr) or a folder (Drive › HR)"
                        aria-label="Add an exclusion"
                        aria-describedby={exclusionError ? "exclusion-error" : undefined}
                        className={cn(inputClass, "h-9 text-[13px]")}
                      />
                      <button
                        type="submit"
                        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-rule-strong px-3 text-[13px] hover:border-ink-3"
                      >
                        <PlusIcon className="size-3.5" />
                        Add
                      </button>
                    </form>
                    {exclusionError ? (
                      <p id="exclusion-error" role="alert" className="mt-2 text-xs text-signal">
                        {exclusionError}
                      </p>
                    ) : null}
                  </li>
                </ul>
              ) : (
                <p className="rounded-lg border border-rule bg-paper-raised px-4 py-3.5 text-[13px] leading-relaxed text-ink-2">
                  When you connect each tool, you choose which channels and folders Luno reads.
                  Anything you leave out is never fetched.
                </p>
              )}
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {[
                  ["Direct messages between people", "Never read, in Slack or Teams"],
                  ["Email", "Private to each mailbox owner"],
                  ["Drive links shared with “anyone”", "Never widen who can see a file"],
                  ["Training AI models on your data", "Off for every workspace"],
                ].map(([title, detail]) => (
                  <li
                    key={title}
                    className="flex items-start gap-3 rounded-lg border border-rule bg-paper p-3"
                  >
                    <LockIcon className="mt-0.5 size-3.5 shrink-0 text-ink-3" strokeWidth={2} />
                    <span>
                      <span className="block text-[13px] font-medium">{title}</span>
                      <span className="block text-xs text-ink-3">{detail}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <Nav
                onBack={back}
                onNext={create}
                nextLabel={pending ? "Creating your workspace…" : "Create workspace"}
                nextDisabled={pending}
              />
            </Step>
          ) : step === "connect" ? (
            <Step
              title="Connect the tools your team uses"
              lead={
                sampleData
                  ? "Every tool here is the Halcyon sample company’s, read with the permissions it has. Start with where decisions happen; you can add more any time."
                  : "Luno reads each one with the permissions it already has. Start with where decisions happen; you can add more any time."
              }
              wide
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="font-mono text-[11px] tracking-[0.06em] text-ink-3 uppercase">
                  {connections.length} connected · recommended for {company}
                </p>
                {recommended.length ? (
                  <button
                    type="button"
                    onClick={connectAll}
                    disabled={pending || !missing.length}
                    className="text-[13px] text-ink-2 underline decoration-rule-strong underline-offset-4 hover:text-ink hover:decoration-signal disabled:no-underline disabled:opacity-50"
                  >
                    Connect all recommended
                  </button>
                ) : null}
              </div>
              {list && !available.size ? (
                <p className="rounded-lg border border-rule bg-paper-raised px-4 py-3.5 text-[13px] leading-relaxed text-ink-2">
                  No tools are set up on this deployment yet: an administrator adds each tool’s
                  OAuth app first. You can skip this and connect them from Connections later.
                </p>
              ) : null}
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {halcyonTools.map((id) => (
                  <ToolCard
                    key={id}
                    connector={connectorById[id]}
                    state={stateFor(id)}
                    available={available.has(id)}
                    sample={sampleData}
                    onConnect={() => setConnecting(connectorById[id])}
                  />
                ))}
              </ul>
              <details className="group rounded-lg border border-rule bg-paper-raised">
                <summary className="cursor-pointer list-none px-4 py-3 text-[13px] text-ink-2 marker:hidden">
                  <span className="group-open:hidden">Show {EXTRA_TOOLS.length} more tools</span>
                  <span className="hidden group-open:inline">Fewer tools</span>
                </summary>
                <ul className="grid grid-cols-1 gap-3 border-t border-rule p-3 sm:grid-cols-2 xl:grid-cols-3">
                  {EXTRA_TOOLS.map((id) => (
                    <ToolCard
                      key={id}
                      connector={connectorById[id]}
                      state={stateFor(id)}
                      available={available.has(id)}
                      sample={sampleData}
                      onConnect={() => setConnecting(connectorById[id])}
                    />
                  ))}
                </ul>
              </details>
              <Nav onNext={next} nextLabel={connections.length ? "Continue" : "Skip for now"} />
            </Step>
          ) : step === "invite" ? (
            <Step
              title="Invite your team"
              lead="Luno gets more useful with every person who asks it things. Each person only ever sees what their own access allows."
            >
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  const v = inviteDraft.trim().toLowerCase()
                  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && !inviteEmails.includes(v)) {
                    setInviteEmails((l) => [...l, v])
                  }
                  setInviteDraft("")
                }}
              >
                <input
                  value={inviteDraft}
                  onChange={(e) => setInviteDraft(e.target.value)}
                  placeholder="name@company.com"
                  aria-label="Invite by email"
                  type="email"
                  className={cn(inputClass, "h-10")}
                />
                <button
                  type="submit"
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md border border-rule-strong px-3.5 text-[13px] hover:border-ink-3"
                >
                  <PlusIcon className="size-3.5" />
                  Add
                </button>
              </form>
              {inviteEmails.length ? (
                <ul className="flex flex-wrap gap-2">
                  {inviteEmails.map((e) => (
                    <li
                      key={e}
                      className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-rule-strong px-3 py-1 text-[13px]"
                    >
                      <span className="truncate">{e}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${e}`}
                        onClick={() => setInviteEmails((l) => l.filter((x) => x !== e))}
                        className="text-ink-3 hover:text-ink"
                      >
                        <XIcon className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[13px] text-ink-3">
                  They get an email with a link, and join {company} when they sign in with that
                  address.
                </p>
              )}
              <Nav
                onBack={back}
                onNext={invite}
                nextDisabled={pending}
                nextLabel={
                  inviteEmails.length
                    ? pending
                      ? "Sending…"
                      : `Invite ${inviteEmails.length} and continue`
                    : "Skip for now"
                }
              />
            </Step>
          ) : (
            <Reading
              company={company}
              sample={sampleData}
              list={list}
              pending={pending}
              onFinish={finish}
            />
          )}
        </main>
      </div>

      {slug ? (
        <ConnectDialog
          connector={connecting}
          slug={slug}
          workspaceName={company || "your"}
          userEmail={user.email}
          sample={sampleData}
          connection={connecting ? connectionOf(connecting.id) : undefined}
          onClose={() => setConnecting(null)}
          onConnected={() => refresh()}
        />
      ) : null}
    </div>
  )
}

const inputClass =
  "h-11 w-full rounded-md border border-rule-strong bg-paper-raised px-3.5 text-[15px] text-ink outline-none transition-colors placeholder:text-ink-3 focus-visible:border-ink"

function Step({
  title,
  lead,
  wide = false,
  children,
}: {
  title: string
  lead: string
  wide?: boolean
  children: React.ReactNode
}) {
  return (
    <section
      className={cn("motion-safe:animate-rise-in", wide ? "max-w-[980px]" : "max-w-[640px]")}
    >
      <h1 className="font-serif text-[2.25rem] leading-[1.05] tracking-[-0.02em] sm:text-[2.75rem]">
        {title}
      </h1>
      <p className="mt-3 max-w-[58ch] text-[15px] leading-relaxed text-ink-2">{lead}</p>
      <div className="mt-8 grid gap-6">{children}</div>
    </section>
  )
}

function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <div className="grid gap-2">
      <p className="text-sm font-medium text-ink">{label}</p>
      {children}
      {hint ? <p className="text-xs text-ink-3">{hint}</p> : null}
    </div>
  )
}

function Nav({
  onBack,
  onNext,
  nextLabel = "Continue",
  nextDisabled = false,
}: {
  onBack?: () => void
  onNext: () => void
  nextLabel?: string
  nextDisabled?: boolean
}) {
  return (
    <div className="mt-2 flex items-center justify-between border-t border-rule pt-6">
      {onBack ? (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm text-ink-3 hover:text-ink"
        >
          <ArrowLeftIcon className="size-3.5" strokeWidth={2} />
          Back
        </button>
      ) : (
        <span />
      )}
      <button
        type="button"
        onClick={onNext}
        disabled={nextDisabled}
        className="inline-flex h-10 items-center gap-2 rounded-md bg-ink px-5 text-sm font-medium text-paper transition-opacity hover:opacity-90 disabled:opacity-40"
      >
        {nextLabel}
        <ArrowRightIcon className="size-3.5" strokeWidth={2} />
      </button>
    </div>
  )
}

function ToolCard({
  connector,
  state,
  available,
  sample,
  onConnect,
}: {
  connector: Connector
  state: ConnectionState | null
  available: boolean
  sample: boolean
  onConnect: () => void
}) {
  const connected = state !== null
  return (
    <li
      className={cn(
        "flex flex-col rounded-lg border bg-paper-raised p-4 transition-colors",
        connected ? "border-ok/40" : "border-rule",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <LogoTile id={connector.id} />
        {connected ? (
          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-ok">
            <CheckIcon className="size-3.5" strokeWidth={2.5} />
            Connected
          </span>
        ) : connector.comingSoon ? (
          <span className="font-mono text-[11px] text-ink-3">Soon</span>
        ) : null}
      </div>
      <p className="mt-3 text-sm font-semibold">{connector.name}</p>
      <p className="mt-1 flex-1 text-[13px] leading-snug text-ink-3">{connector.blurb}</p>
      {!connected ? (
        <>
          <button
            type="button"
            onClick={onConnect}
            disabled={!available}
            className="mt-4 h-8 rounded-md border border-rule-strong text-[13px] font-medium transition-colors hover:border-ink-3 disabled:opacity-40"
          >
            Connect
          </button>
          {!available && !connector.comingSoon ? (
            <p className="mt-2 font-mono text-[10px] text-ink-3">
              {sample ? "Not in the sample company" : "Not set up on this deployment"}
            </p>
          ) : null}
        </>
      ) : (
        <p className="mt-4 flex items-center gap-1.5 font-mono text-[11px] text-ink-3">
          {state === "failing" ? (
            <>
              <span className="size-1.5 rounded-full bg-signal" />
              Needs attention
            </>
          ) : state === "ready" ? (
            <>
              <span className="size-1.5 rounded-full bg-ok" />
              Read and searchable
            </>
          ) : (
            <>
              <span className="live-dot size-1.5 rounded-full bg-ok text-ok" />
              Reading, newest first
            </>
          )}
        </p>
      )}
    </li>
  )
}

function ToggleRow({
  title,
  detail,
  checked,
  onChange,
}: {
  title: string
  detail: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <li className="flex items-center justify-between gap-3 px-4 py-3">
      <span>
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-ink-3">{detail}</span>
      </span>
      <span className="flex items-center gap-2.5">
        <span className={cn("font-mono text-[11px]", checked ? "text-signal" : "text-ink-3")}>
          {checked ? "Excluded" : "Included"}
        </span>
        <Switch checked={checked} onCheckedChange={onChange} aria-label={`Exclude ${title}`} />
      </span>
    </li>
  )
}
