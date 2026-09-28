"use client"

import { EyeIcon, PanelRightIcon, PlusIcon, XIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { domAnimation, LazyMotion, MotionConfig } from "motion/react"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"

import { useFollow } from "@/components/marketing/demos/use-follow"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { ask, stop } from "@/lib/answers/client"
import { conversationFrom } from "@/lib/answers/convert"
import {
  getConversation,
  putConversation,
  useConversation,
  type Conversation,
  type LunoMessage,
} from "@/lib/answers/store"
import type { AskChoices } from "@/lib/answers/types"
import type { Schemas } from "@/lib/api/types"
import type { AppId } from "@/lib/demo/providers"
import { fmtTime } from "@/lib/demo/time"
import { avatarFor } from "@/lib/people"
import { cn } from "@/lib/utils"

import { AppIcon } from "../common/logos"
import { ConnectRestNotice } from "../connections/connect-rest"
import { Avatar, LunoMark } from "../common/person"
import { useAppSession } from "../shell/session-context"
import { LunoAnswer } from "./answer"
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

const GENERAL_SUGGESTIONS: { q: string; apps: AppId[]; note: string }[] = [
  { q: "What should I focus on today?", apps: [], note: "From what changed since yesterday" },
  { q: "What did we decide this week?", apps: [], note: "Decisions, with who made them" },
  { q: "What changed since Monday?", apps: [], note: "A catch-up" },
  { q: "Who knows the most about our billing?", apps: [], note: "Find the expert" },
]

export function AskView({
  conversationId,
  initial = null,
  choices,
  initialQuestion,
  initialViewAs = null,
}: {
  conversationId?: string
  /** The conversation as the server has it (for a conversation’s own page). */
  initial?: Schemas["ConversationOut"] | null
  choices: AskChoices
  initialQuestion?: string
  initialViewAs?: string | null
}) {
  const { base, connected, workspace, user } = useAppSession()
  const router = useRouter()
  const hydrated = useHydrated()
  // A conversation started on this page has a local key until its server id is known.
  const [localId, setLocalId] = useState<string | null>(null)
  const activeId = conversationId ?? localId
  const live = useConversation(activeId)
  const [loaded] = useState<Conversation | null>(() =>
    initial ? conversationFrom(initial, workspace.timezone) : null,
  )
  const conversation = live ?? loaded
  // A conversation loaded from the server joins the live ones, so feedback and
  // follow-ups update it in place.
  useEffect(() => {
    if (loaded && !getConversation(loaded.id)) putConversation(loaded)
  }, [loaded])

  const [audienceChoice, setAudienceChoice] = useState<string | null>(null)
  const [viewAsChoice, setViewAsChoice] = useState<string | null | undefined>(undefined)
  const audience = audienceChoice ?? conversation?.audience ?? "dm"
  const viewAs = viewAsChoice === undefined ? (conversation?.viewAs ?? null) : viewAsChoice
  const previewed = viewAs ? (choices.people.find((p) => p.id === viewAs) ?? null) : null
  const me = avatarFor(user)
  const [draft, setDraft] = useState("")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [inspectorOpen, setInspectorOpen] = useState(true)
  const [sheetOpen, setSheetOpen] = useState(false)

  const messages = conversation?.messages ?? []
  const lunoMessages = messages.filter((m): m is LunoMessage => m.role === "luno")
  const latest = lunoMessages.at(-1) ?? null
  const selected = lunoMessages.find((m) => m.id === selectedId) ?? latest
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

  const onConversation = (id: string) => {
    // The new conversation now has its server id: show it at its own URL, and list it.
    setLocalId(id)
    router.replace(`${base}/ask/${id}`)
  }

  const submit = (question: string, over?: { audience?: string; viewAs?: string | null }) => {
    const q = question.trim()
    if (!q) return
    const nextAudience = over?.audience ?? audience
    const nextViewAs = over?.viewAs !== undefined ? over.viewAs : viewAs
    if (conversation && !getConversation(conversation.id)) putConversation(conversation)
    const continuing = conversation && !conversation.id.startsWith("new_")
    const result = ask({
      slug: workspace.slug,
      timeZone: workspace.timezone,
      conversationId: continuing ? conversation.id : undefined,
      question: q,
      audience: nextAudience,
      viewAs: nextViewAs,
      onConversation: continuing ? undefined : onConversation,
    })
    setDraft("")
    setSelectedId(result.messageId)
    follow.reset()
    if (!continuing) setLocalId(result.conversationId)
  }

  // A question handed over in the URL (from Home, the command menu or onboarding) is asked once.
  const asked = useRef(false)
  useEffect(() => {
    if (asked.current || conversationId || !initialQuestion) return
    asked.current = true
    const result = ask({
      slug: workspace.slug,
      timeZone: workspace.timezone,
      question: initialQuestion,
      audience: "dm",
      viewAs: initialViewAs,
      onConversation: (id) => {
        setLocalId(id)
        router.replace(`${base}/ask/${id}`)
      },
    })
    setLocalId(result.conversationId)
  }, [conversationId, initialQuestion, initialViewAs, base, router, workspace])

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

  const changeViewAs = (p: string | null) => {
    setViewAsChoice(p)
    // Previews answer privately.
    if (p) setAudienceChoice("dm")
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
      onAudience={(a) => {
        setAudienceChoice(a)
        if (a !== "dm") setViewAsChoice(null)
      }}
      viewAs={viewAs}
      onViewAs={changeViewAs}
      choices={choices}
    />
  )

  const missing = hydrated && conversationId && !conversation

  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
        <div className="flex h-[calc(100dvh-3rem)] min-h-0">
          <div className="flex min-w-0 flex-1 flex-col">
            {viewAs && previewed ? (
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-signal/20 bg-signal-soft/60 px-4 py-2 text-[13px]">
                <span className="flex min-w-0 items-center gap-2 text-ink">
                  <EyeIcon className="size-3.5 shrink-0 text-signal" strokeWidth={2} />
                  <span className="truncate">
                    Previewing as <strong className="font-semibold">{previewed?.name}</strong>
                    {previewed?.title ? ` · ${previewed.title}` : ""}. Answers use only what{" "}
                    {previewed?.name.split(" ")[0]} can open — and never more than you can.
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
                      Inside Luno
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
                          <Avatar person={me} size="md" className="mt-0.5" />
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
                        <LunoAnswer
                          key={msg.id}
                          message={msg}
                          conversationId={conversation!.id}
                          audience={msg.meta?.audience ?? conversation!.audience}
                          choices={choices}
                          selected={selected?.id === msg.id && lunoMessages.length > 1}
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
                  <p className="font-serif text-2xl">This conversation isn’t here</p>
                  <p className="mt-2 text-[13px] text-ink-3">
                    It was deleted, or it belongs to someone else. Conversations are private to
                    whoever asked.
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
                sample={workspace.sampleData}
                choices={choices}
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
              <SheetTitle className="sr-only">Inside Luno</SheetTitle>
              <SheetDescription className="sr-only">How Luno built this answer.</SheetDescription>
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
  sample,
  choices,
  onAsk,
}: {
  composer: React.ReactNode
  connectedCount: number
  sample: boolean
  choices: AskChoices
  onAsk: (q: string, over?: { audience?: string; viewAs?: string | null }) => void
}) {
  const suggestions = sample ? SUGGESTIONS : GENERAL_SUGGESTIONS
  const intern = choices.people.find((p) => p.name === "Sam Ortiz")
  const launch = choices.audiences.find((a) => a.label === "#launch-atlas")
  const pellam = choices.audiences.find((a) => a.surface === "teams" && a.external > 0)
  const rules = sample
    ? [
        intern
          ? {
              label: "Salaries, as the support intern",
              q: "What’s the salary band for senior engineers?",
              over: { viewAs: intern.id, audience: "dm" },
            }
          : null,
        launch
          ? {
              label: "Atlas, answered in #launch-atlas",
              q: "Why did Atlas slip to Oct 14?",
              over: { audience: launch.id, viewAs: null },
            }
          : null,
        pellam
          ? {
              label: "Pellam, in the shared Teams channel",
              q: "What does Pellam need before rollout?",
              over: { audience: pellam.id, viewAs: null },
            }
          : null,
      ].filter((r) => r !== null)
    : []
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-[760px] flex-col px-5 pt-[8vh] pb-16 sm:px-8">
        <LunoMark size="lg" />
        <h1 className="mt-6 font-serif text-[2.5rem] leading-[1.05] tracking-[-0.025em] sm:text-[3rem]">
          What do you want to <em>know</em>?
        </h1>
        <p className="mt-3 text-[15px] text-ink-2">
          Luno answers from {connectedCount} connected {connectedCount === 1 ? "tool" : "tools"},
          with receipts, and only from what you can open.
        </p>
        <ConnectRestNotice className="mt-5" />
        <div className="mt-6">{composer}</div>

        <p className="mt-10 font-mono text-[11px] tracking-[0.08em] text-ink-3 uppercase">
          Try one
        </p>
        <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {suggestions.map((s) => (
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

        {rules.length ? (
          <div className="mt-8 rounded-lg border border-rule bg-paper p-4">
            <p className="text-[13px] font-medium">See the permission rule at work</p>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-3">
              Ask the same thing as someone else, or where more people will read it. Luno only uses
              what every reader can open.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {rules.map((r) => (
                <button
                  key={r.label}
                  type="button"
                  onClick={() => onAsk(r.q, r.over)}
                  className="inline-flex h-8 items-center rounded-md border border-rule-strong bg-paper-raised px-3 text-[13px] hover:border-ink-3"
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}
