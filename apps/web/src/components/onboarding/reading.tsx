"use client"

// The last step of setup: Muse reading for the first time. A pure function of time,
// like the landing page figures: counters, per-tool progress and a feed of what it’s
// learning (links, decisions, conflicts, promises, permissions), then “ready”.
import { ArrowRightIcon, CheckIcon } from "lucide-react"
import { AnimatePresence, domAnimation, LazyMotion, m, MotionConfig } from "motion/react"
import { useState } from "react"

import { AppIcon, LogoTile } from "@/components/app/common/logos"
import { MuseMark } from "@/components/app/common/person"
import { easeOut, useTicker } from "@/lib/demo/hooks"
import { connectorById, halcyonTools, type AppId, type ConnectorId } from "@/lib/demo/providers"
import { usePrefersReducedMotion } from "@/components/marketing/live-demo/use-demo-clock"
import { cn } from "@/lib/utils"

const END = 10_500

type FeedItem = {
  at: number
  app: AppId
  needs: ConnectorId
  label: string
  text: string
  tone?: "signal" | "ok"
}

const FEED: FeedItem[] = [
  {
    at: 500,
    app: "slack",
    needs: "slack",
    label: "Permissions",
    text: "Mapped 212 channels to their exact members",
  },
  {
    at: 1300,
    app: "linear",
    needs: "linear",
    label: "Linked",
    text: "ATL-212 → Atlas, by its ATL- prefix",
  },
  {
    at: 2100,
    app: "meet",
    needs: "google",
    label: "Decision",
    text: "Atlas launches Oct 14 · Sofia, at the Sep 11 launch sync",
  },
  {
    at: 2800,
    app: "meet",
    needs: "google",
    label: "Replaced",
    text: "Atlas launch date: Sep 30 → Oct 14",
    tone: "ok",
  },
  {
    at: 3600,
    app: "notion",
    needs: "notion",
    label: "Conflict",
    text: "Free trial: 14 days on the pricing page, 30 in the sales playbook",
    tone: "signal",
  },
  {
    at: 4400,
    app: "slack",
    needs: "slack",
    label: "Promise",
    text: "Priya will review PR #2231 “by Wednesday”",
  },
  {
    at: 5200,
    app: "teams",
    needs: "teams",
    label: "Shared channel",
    text: "Pellam × Halcyon: 6 people, 2 from Pellam. Answers there use only what all 6 can see",
  },
  {
    at: 6000,
    app: "teams",
    needs: "teams",
    label: "Fact",
    text: "Pellam needs Entra ID SSO before its Oct 19 rollout (QBR, Sep 15)",
  },
  {
    at: 6800,
    app: "hubspot",
    needs: "hubspot",
    label: "Fact",
    text: "Acme renewal: $84,000, due Oct 30",
  },
  {
    at: 7500,
    app: "gmail",
    needs: "google",
    label: "Permissions",
    text: "118 mailboxes, each visible only to its owner",
  },
  {
    at: 8200,
    app: "github",
    needs: "github",
    label: "Expertise",
    text: "Priya Raman: payment retries, durable queue, edge proxy",
  },
  {
    at: 8900,
    app: "slides",
    needs: "google",
    label: "Stale",
    text: "Q3 board update, slide 6 still says Sep 30",
    tone: "signal",
  },
]

const TARGETS = [
  { label: "Documents read", value: 41_862 },
  { label: "People recognised", value: 312 },
  { label: "Decisions found", value: 1_284 },
  { label: "Facts learned", value: 9_406 },
]

function fmt(n: number) {
  return Math.round(n).toLocaleString("en-US")
}

export function Reading({
  company,
  connected,
  excluded,
  pending,
  onFinish,
}: {
  company: string
  connected: ConnectorId[]
  excluded: string[]
  pending: boolean
  onFinish: (firstQuestion?: string) => void
}) {
  const reduced = usePrefersReducedMotion()
  const [time, setTime] = useState(0)
  const t = reduced ? END : Math.min(time, END)
  useTicker(!reduced && time < END, setTime)
  const done = t >= END

  const tools = connected.filter((id) => connectorById[id])
  const share =
    tools.reduce((a, id) => a + (halcyonTools.includes(id) ? connectorById[id].documents : 0), 0) /
    halcyonTools.reduce((a, id) => a + connectorById[id].documents, 0)
  const scale = Math.max(0.04, share)

  const feed = FEED.filter((f) => tools.includes(f.needs) && f.at <= t).reverse()
  const skip = excluded.length && tools.includes("slack") && t >= 3000 ? excluded : []

  const questions = [
    tools.includes("linear") || tools.includes("slack") ? "Why did Atlas slip to Oct 14?" : null,
    tools.includes("hubspot") || tools.includes("google")
      ? "Prep me for the Acme renewal call"
      : null,
    tools.includes("teams") ? "What does Pellam need before rollout?" : null,
    "What should I focus on today?",
  ].filter(Boolean) as string[]

  if (tools.length === 0) {
    return (
      <section className="max-w-[640px] motion-safe:animate-rise-in">
        <MuseMark size="lg" />
        <h1 className="mt-6 font-serif text-[2.5rem] leading-[1.05] tracking-[-0.02em]">
          Nothing to read yet
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          You can finish now and connect tools from Connections. Muse answers only from what it can
          read, so until then it will mostly say it couldn’t find things.
        </p>
        <button
          type="button"
          disabled={pending}
          onClick={() => onFinish()}
          className="mt-8 inline-flex h-11 items-center gap-2 rounded-md bg-ink px-5 text-[15px] font-medium text-paper hover:opacity-90 disabled:opacity-60"
        >
          Open Muse
          <ArrowRightIcon className="size-4" strokeWidth={2} />
        </button>
      </section>
    )
  }

  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
        <section className="motion-safe:animate-rise-in">
          <div className="flex items-center gap-3">
            <MuseMark size="lg" />
            <p className="flex items-center gap-2 font-mono text-[11px] tracking-[0.06em] text-ink-3 uppercase">
              {done ? (
                <>
                  <CheckIcon className="size-3.5 text-ok" strokeWidth={2.5} /> First pass done
                </>
              ) : (
                <>
                  <span className="live-dot size-1.5 rounded-full bg-signal text-signal" /> Reading{" "}
                  {company}
                </>
              )}
            </p>
          </div>
          <h1
            className="mt-5 font-serif text-[2.25rem] leading-[1.05] tracking-[-0.02em] sm:text-[2.75rem]"
            aria-live="polite"
          >
            {done ? "Muse is ready." : "Muse is reading, newest first."}
          </h1>
          <p className="mt-3 max-w-[60ch] text-[15px] leading-relaxed text-ink-2">
            {done
              ? `It has read enough to answer. The full history keeps syncing in the background, about three hours for a company ${company}’s size.`
              : "It links what it reads to people, projects and customers, pulls out dated facts, and keeps each one’s permissions."}
          </p>

          <div className="mt-10 grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <div className="space-y-8">
              <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-rule bg-rule">
                {TARGETS.map((c, i) => (
                  <div key={c.label} className="bg-paper-raised px-4 py-4">
                    <dt className="text-xs text-ink-3">{c.label}</dt>
                    <dd className="mt-1 text-[1.75rem] leading-none font-semibold tracking-[-0.02em] text-ink">
                      {fmt(c.value * scale * easeOut((t - i * 250) / 9000))}
                    </dd>
                  </div>
                ))}
              </dl>

              <div>
                <p className="mb-3 font-mono text-[11px] tracking-[0.06em] text-ink-3 uppercase">
                  Tools
                </p>
                <ul className="space-y-3">
                  {tools.map((id, i) => {
                    const c = connectorById[id]
                    const p =
                      Math.min(0.99, easeOut((t - i * 400) / 9500)) * (0.34 + (i % 3) * 0.09)
                    return (
                      <li key={id} className="flex items-center gap-3">
                        <LogoTile id={id} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-3 text-[13px]">
                            <span className="font-medium">{c.name}</span>
                            <span className="font-mono text-[11px] text-ink-3 tabular-nums">
                              {fmt(c.documents * p)} {c.short ?? c.unit}
                            </span>
                          </div>
                          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-rule">
                            <div
                              className="h-full rounded-full bg-ink transition-[width] duration-200"
                              style={{ width: `${Math.round(p * 100)}%` }}
                            />
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </div>
            </div>

            <div className="flex min-h-[420px] flex-col rounded-lg border border-rule bg-paper-raised">
              <div className="flex items-center justify-between border-b border-rule px-4 py-3">
                <p className="text-[13px] font-semibold">What Muse is learning</p>
                <p className="font-mono text-[11px] text-ink-3 tabular-nums">
                  {feed.length + skip.length} events
                </p>
              </div>
              <ol className="flex-1 space-y-0 overflow-hidden px-4 py-2" aria-live="off">
                <AnimatePresence initial={false}>
                  {skip.map((x) => (
                    <m.li
                      key={`skip-${x}`}
                      layout
                      initial={{ opacity: 0, y: -8 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="flex items-start gap-3 border-b border-rule py-2.5 text-[13px] last:border-b-0"
                    >
                      <span className="mt-0.5 w-24 shrink-0 font-mono text-[10px] tracking-[0.06em] text-ink-3 uppercase">
                        Skipped
                      </span>
                      <span className="text-ink-2">{x} — excluded, never fetched</span>
                    </m.li>
                  ))}
                  {feed.map((f) => (
                    <m.li
                      key={f.at}
                      layout
                      initial={{ opacity: 0, y: -8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.28, ease: [0.2, 0.7, 0.2, 1] }}
                      className="flex items-start gap-3 border-b border-rule py-2.5 text-[13px] last:border-b-0"
                    >
                      <span
                        className={cn(
                          "mt-0.5 w-24 shrink-0 font-mono text-[10px] tracking-[0.06em] uppercase",
                          f.tone === "signal"
                            ? "text-signal"
                            : f.tone === "ok"
                              ? "text-ok"
                              : "text-ink-3",
                        )}
                      >
                        {f.label}
                      </span>
                      <AppIcon app={f.app} className="mt-0.5 size-3.5" />
                      <span className="text-ink-2">{f.text}</span>
                    </m.li>
                  ))}
                </AnimatePresence>
              </ol>
            </div>
          </div>

          <AnimatePresence>
            {done ? (
              <m.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, ease: [0.2, 0.7, 0.2, 1] }}
                className="mt-10 rounded-lg border border-rule bg-paper-raised p-5 sm:p-6"
              >
                <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-serif text-[1.5rem] leading-tight tracking-[-0.01em]">
                      Ask your first question
                    </p>
                    <p className="mt-1 text-[13px] text-ink-3">
                      These already have answers in what Muse just read.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => onFinish()}
                    className="inline-flex h-11 shrink-0 items-center gap-2 rounded-md bg-ink px-5 text-[15px] font-medium text-paper shadow-[0_8px_20px_-10px_rgb(21_20_18/0.5)] hover:opacity-90 disabled:opacity-60"
                  >
                    {pending ? "Opening…" : "Open Muse"}
                    <ArrowRightIcon className="size-4" strokeWidth={2} />
                  </button>
                </div>
                <div className="mt-5 flex flex-wrap gap-2">
                  {questions.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={pending}
                      onClick={() => onFinish(q)}
                      className="inline-flex h-9 items-center rounded-full border border-rule-strong bg-paper px-3.5 text-[13px] text-ink-2 transition-colors hover:border-ink-3 hover:text-ink disabled:opacity-60"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </m.div>
            ) : null}
          </AnimatePresence>
        </section>
      </MotionConfig>
    </LazyMotion>
  )
}
