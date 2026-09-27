"use client"

import { EyeIcon, PanelRightIcon, PlusIcon, XIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { domAnimation, LazyMotion, MotionConfig } from "motion/react"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"

import { useFollow } from "@/components/marketing/demos/use-follow"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { canPostTo, type AudienceId } from "@/lib/demo/access"
import { ask, stop } from "@/lib/demo/ask-client"
import type { PersonId } from "@/lib/demo/people"
import type { AppId } from "@/lib/demo/providers"
import { useStore, type MuseMessage } from "@/lib/demo/store"
import { fmtTime } from "@/lib/demo/time"
import { cn } from "@/lib/utils"

import { AppIcon } from "../common/logos"
import { ConnectRestNotice } from "../connections/connect-rest"
import { Avatar, MuseMark } from "../common/person"
import { useAppSession } from "../shell/session-context"
import { MuseAnswer } from "./answer"
import { Composer } from "./composer"
import { Inspector } from "./inspector"

const SUGGESTIONS: { q: string; apps: AppId[]; note: string }[] = [
  {
    q: "Why did Atlas slip to Oct 14?",
    apps: ["linear", "slack", "meet"],
    note: "Traces a decision across three tools",
  },
  {
    q: "Prep me for the Acme renewal call",
    apps: ["gmail", "hubspot", "meet"],
    note: "Meeting prep, with a follow-up to approve",
  },
  {
    q: "What does Pellam need before rollout?",
    apps: ["teams", "linear"],
    note: "From a shared Teams channel",
  },
  { q: "How long is the free trial?", apps: ["notion", "docs"], note: "Two sources disagree" },
  { q: "What changed on Atlas since Monday?", apps: ["github", "slack"], note: "A catch-up" },
  { q: "What did we believe about Atlas on Sep 10?", apps: ["meet", "slack"], note: "Time travel" },
]

function subscribeNothing() {
  return () => {}
}

/** False during server render and hydration, true after. */
function useHydrated() {
  return useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  )
}

export function AskView({
  conversationId,
  initialQuestion,
  initialViewAs = null,
}: {
  conversationId?: string
  initialQuestion?: string
  initialViewAs?: PersonId | null
}) {
  const { base, people, connected } = useAppSession()
  const router = useRouter()
  const hydrated = useHydrated()
  const conversations = useStore((s) => s.conversations)
  const conversation = conversations.find((c) => c.id === conversationId) ?? null

  const [audienceChoice, setAudienceChoice] = useState<AudienceId | null>(null)
  const [viewAsChoice, setViewAsChoice] = useState<PersonId | null | undefined>(undefined)
  const audience = audienceChoice ?? conversation?.audience ?? "dm"
  const viewAs = viewAsChoice === undefined ? (conversation?.viewAs ?? null) : viewAsChoice
  const [draft, setDraft] = useState("")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [inspectorOpen, setInspectorOpen] = useState(true)
  const [sheetOpen, setSheetOpen] = useState(false)

  const messages = conversation?.messages ?? []
  const museMessages = messages.filter((m): m is MuseMessage => m.role === "muse")
  const latest = museMessages.at(-1) ?? null
  const selected = museMessages.find((m) => m.id === selectedId) ?? latest
  const streaming = latest ? latest.status === "thinking" || latest.status === "streaming" : false

  const paneRef = useRef<HTMLDivElement>(null)
  const lastRuns = latest?.blocks.at(-1)?.runs ?? []
  const lastText = lastRuns.reduce(
    (n, r) => n + ("t" in r ? r.t.length : "strong" in r ? r.strong.length : 1),
    0,
  )
  const followKey = latest
    ? `${latest.id}:${latest.status}:${latest.blocks.length}:${latest.steps.length}:${lastText}`
    : ""
  const follow = useFollow(paneRef, followKey)

  const submit = (question: string, over?: { audience?: AudienceId; viewAs?: PersonId | null }) => {
    const q = question.trim()
    if (!q) return
    const nextAudience = over?.audience ?? audience
    const nextViewAs = over?.viewAs !== undefined ? over.viewAs : viewAs
    const result = ask({ conversationId, question: q, audience: nextAudience, viewAs: nextViewAs })
    setDraft("")
    setSelectedId(result.messageId)
    follow.reset()
    if (!conversationId) router.replace(`${base}/ask/${result.conversationId}`)
  }

  // A question handed over in the URL (from Home, the command menu or onboarding) is asked once.
  const asked = useRef(false)
  useEffect(() => {
    if (asked.current || conversationId || !initialQuestion) return
    asked.current = true
    const result = ask({ question: initialQuestion, audience: "dm", viewAs: initialViewAs })
    router.replace(`${base}/ask/${result.conversationId}`)
  }, [conversationId, initialQuestion, initialViewAs, base, router])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        latest &&
        (latest.status === "thinking" || latest.status === "streaming")
      )
        stop(latest.id)
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "i") {
        e.preventDefault()
        if (window.matchMedia("(min-width: 1280px)").matches) setInspectorOpen((o) => !o)
        else setSheetOpen((o) => !o)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [latest])

  const inspect = (id: string) => {
    setSelectedId(id)
    if (window.matchMedia("(min-width: 1280px)").matches) setInspectorOpen(true)
    else setSheetOpen(true)
  }

  const changeViewAs = (p: PersonId | null) => {
    setViewAsChoice(p)
    if (!canPostTo(audience, p ?? "tom")) setAudienceChoice("dm")
  }

  const composer = (large: boolean) => (
    <Composer
      large={large}
      autoFocus={large}
      value={draft}
      onChange={setDraft}
      onSubmit={() => submit(draft)}
      onStop={() => latest && stop(latest.id)}
      streaming={streaming}
      audience={audience}
      onAudience={setAudienceChoice}
      viewAs={viewAs}
      onViewAs={changeViewAs}
    />
  )

  const missing = hydrated && conversationId && !conversation

  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
        <div className="flex h-[calc(100dvh-3rem)] min-h-0">
          <div className="flex min-w-0 flex-1 flex-col">
            {viewAs ? (
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-signal/20 bg-signal-soft/60 px-4 py-2 text-[13px]">
                <span className="flex min-w-0 items-center gap-2 text-ink">
                  <EyeIcon className="size-3.5 shrink-0 text-signal" strokeWidth={2} />
                  <span className="truncate">
                    Previewing as <strong className="font-semibold">{people[viewAs].name}</strong> ·{" "}
                    {people[viewAs].role}. Answers use only what {people[viewAs].name.split(" ")[0]}{" "}
                    can open.
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => changeViewAs(null)}
                  className="inline-flex shrink-0 items-center gap-1 text-xs text-ink-2 hover:text-ink"
                >
                  <XIcon className="size-3.5" />
                  Exit preview
                </button>
              </div>
            ) : null}

            {conversation || (conversationId && !hydrated) ? (
              <>
                <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-rule px-4">
                  <p className="min-w-0 truncate text-[13px] font-medium">
                    {conversation?.title ?? ""}
                  </p>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => router.push(`${base}/ask`)}
                      className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-ink-2 hover:bg-paper-sunken hover:text-ink"
                    >
                      <PlusIcon className="size-3.5" strokeWidth={2} />
                      New
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.matchMedia("(min-width: 1280px)").matches)
                          setInspectorOpen((o) => !o)
                        else setSheetOpen(true)
                      }}
                      aria-pressed={inspectorOpen}
                      className={cn(
                        "inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs transition-colors hover:bg-paper-sunken hover:text-ink",
                        inspectorOpen ? "text-ink xl:bg-paper-sunken" : "text-ink-2",
                      )}
                    >
                      <PanelRightIcon className="size-3.5" strokeWidth={1.75} />
                      Inside Muse
                    </button>
                  </div>
                </div>
                <div
                  ref={paneRef}
                  onScroll={follow.onScroll}
                  className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
                >
                  <div className="mx-auto w-full max-w-[780px] space-y-10 px-5 py-8 sm:px-8">
                    {messages.map((msg, i) =>
                      msg.role === "user" ? (
                        <div
                          key={msg.id}
                          className={cn(
                            "flex gap-3 sm:gap-4",
                            i > 0 && "border-t border-rule pt-10",
                          )}
                        >
                          <Avatar person={people.tom} size="md" className="mt-0.5" />
                          <div className="min-w-0">
                            <p className="font-mono text-[11px] text-ink-3 tabular-nums">
                              You · {fmtTime(msg.at)}
                            </p>
                            <p className="mt-1 text-[1.1875rem] leading-snug font-medium tracking-[-0.01em] text-ink">
                              {msg.text}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <MuseAnswer
                          key={msg.id}
                          message={msg}
                          conversationId={conversation!.id}
                          audience={conversation!.audience}
                          selected={selected?.id === msg.id && museMessages.length > 1}
                          last={msg.id === latest?.id}
                          onInspect={() => inspect(msg.id)}
                          onFollowup={(q) => submit(q)}
                          onReask={(a) => {
                            setAudienceChoice(a)
                            submit(msg.question, { audience: a, viewAs: null })
                          }}
                        />
                      ),
                    )}
                  </div>
                </div>
                <div className="shrink-0 border-t border-rule bg-background/95 px-4 py-3 backdrop-blur-sm sm:px-6">
                  <div className="mx-auto w-full max-w-[780px]">{composer(false)}</div>
                </div>
              </>
            ) : missing ? (
              <div className="flex flex-1 items-center justify-center p-8 text-center">
                <div>
                  <p className="font-serif text-2xl">This conversation isn’t on this device</p>
                  <p className="mt-2 text-[13px] text-ink-3">
                    Conversations in the prototype are kept in your browser.
                  </p>
                  <button
                    type="button"
                    onClick={() => router.push(`${base}/ask`)}
                    className="mt-6 h-9 rounded-md bg-ink px-4 text-[13px] font-medium text-paper"
                  >
                    Ask something new
                  </button>
                </div>
              </div>
            ) : (
              <EmptyState
                composer={composer(true)}
                connectedCount={connected.length}
                onAsk={(q, over) => {
                  if (over?.viewAs !== undefined) setViewAsChoice(over.viewAs)
                  if (over?.audience) setAudienceChoice(over.audience)
                  submit(q, over)
                }}
              />
            )}
          </div>

          {conversation && inspectorOpen ? (
            <aside className="hidden w-[380px] shrink-0 border-l border-rule bg-paper xl:block">
              <Inspector message={selected} onClose={() => setInspectorOpen(false)} />
            </aside>
          ) : null}
          <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
            <SheetContent
              side="right"
              className="w-full max-w-[400px] border-rule bg-paper p-0 [&>button]:hidden"
            >
              <SheetTitle className="sr-only">Inside Muse</SheetTitle>
              <SheetDescription className="sr-only">How Muse built this answer.</SheetDescription>
              <Inspector message={selected} onClose={() => setSheetOpen(false)} />
            </SheetContent>
          </Sheet>
        </div>
      </MotionConfig>
    </LazyMotion>
  )
}

function EmptyState({
  composer,
  connectedCount,
  onAsk,
}: {
  composer: React.ReactNode
  connectedCount: number
  onAsk: (q: string, over?: { audience?: AudienceId; viewAs?: PersonId | null }) => void
}) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-[760px] flex-col px-5 pt-[8vh] pb-16 sm:px-8">
        <MuseMark size="lg" />
        <h1 className="mt-6 font-serif text-[2.5rem] leading-[1.05] tracking-[-0.025em] sm:text-[3rem]">
          What do you want to <em>know</em>?
        </h1>
        <p className="mt-3 text-[15px] text-ink-2">
          Muse answers from {connectedCount} connected {connectedCount === 1 ? "tool" : "tools"},
          with receipts, and only from what you can open.
        </p>
        <ConnectRestNotice className="mt-5" />
        <div className="mt-6">{composer}</div>

        <p className="mt-10 font-mono text-[11px] tracking-[0.08em] text-ink-3 uppercase">
          Try one
        </p>
        <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {SUGGESTIONS.map((s) => (
            <li key={s.q}>
              <button
                type="button"
                onClick={() => onAsk(s.q)}
                className="group flex w-full flex-col items-start gap-2 rounded-lg border border-rule bg-paper-raised px-3.5 py-3 text-left transition-colors hover:border-rule-strong"
              >
                <span className="text-sm text-ink">{s.q}</span>
                <span className="flex items-center gap-2 font-mono text-[11px] text-ink-3">
                  <span className="flex gap-1">
                    {s.apps.map((a) => (
                      <AppIcon key={a} app={a} className="size-3" />
                    ))}
                  </span>
                  {s.note}
                </span>
              </button>
            </li>
          ))}
        </ul>

        <div className="mt-8 rounded-lg border border-rule bg-paper p-4">
          <p className="text-[13px] font-medium">See the permission rule at work</p>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-3">
            Ask the same thing as someone else, or where more people will read it. Muse only uses
            what every reader can open.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                onAsk("What’s the salary band for senior engineers?", {
                  viewAs: "sam",
                  audience: "dm",
                })
              }
              className="inline-flex h-8 items-center rounded-md border border-rule-strong bg-paper-raised px-3 text-[13px] hover:border-ink-3"
            >
              Salaries, as the support intern
            </button>
            <button
              type="button"
              onClick={() =>
                onAsk("Why did Atlas slip to Oct 14?", { audience: "launch-atlas", viewAs: null })
              }
              className="inline-flex h-8 items-center rounded-md border border-rule-strong bg-paper-raised px-3 text-[13px] hover:border-ink-3"
            >
              Atlas, answered in #launch-atlas
            </button>
            <button
              type="button"
              onClick={() =>
                onAsk("What does Pellam need before rollout?", {
                  audience: "pellam-teams",
                  viewAs: null,
                })
              }
              className="inline-flex h-8 items-center rounded-md border border-rule-strong bg-paper-raised px-3 text-[13px] hover:border-ink-3"
            >
              Pellam, in the shared Teams channel
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
