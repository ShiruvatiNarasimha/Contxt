"use client"

// The last step of setup: Luno reading for the first time, with its real progress.
// Figures, per-tool bars and the feed all come from the workspace’s connections as
// the sync jobs report them (polled by the flow), then “ready” once nothing is left
// to read or index.
import { ArrowRightIcon, CheckIcon } from "lucide-react"
import { AnimatePresence, domAnimation, LazyMotion, m, MotionConfig } from "motion/react"

import { ConnectorLogo, LogoTile } from "@/components/app/common/logos"
import { LunoMark } from "@/components/app/common/person"
import type { ConnectionList } from "@/lib/connections/use-polled-connections"
import { feedOf } from "@/lib/connections/feed"
import { count, percent, totals } from "@/lib/connections/status"
import { isConnectorId } from "@/lib/demo/providers"
import { cn } from "@/lib/utils"

const SAMPLE_QUESTIONS = [
  "Why did Atlas slip to Oct 14?",
  "Prep me for the Acme renewal call",
  "What does Pellam need before rollout?",
  "What should I focus on today?",
]

const QUESTIONS = ["What should I focus on today?", "What did we decide this week?"]

export function Reading({
  company,
  sample,
  list,
  pending,
  onFinish,
}: {
  company: string
  sample: boolean
  list: ConnectionList | null
  pending: boolean
  onFinish: (firstQuestion?: string) => void
}) {
  const connections = list?.connections ?? []
  const sum = totals(connections)
  const places = connections.flatMap((c) => c.streams.filter((s) => s.status !== "excluded"))
  const done = list !== null && connections.length > 0 && !connections.some((c) => c.syncing)
  const feed = list ? feedOf(list) : []

  if (list && connections.length === 0) {
    return (
      <section className="max-w-[640px] motion-safe:animate-rise-in">
        <LunoMark size="lg" />
        <h1 className="mt-6 font-serif text-[2.5rem] leading-[1.05] tracking-[-0.02em]">
          Nothing to read yet
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          You can finish now and connect tools from Connections. Luno answers only from what it can
          read, so until then it will mostly say it couldn’t find things.
        </p>
        <button
          type="button"
          disabled={pending}
          onClick={() => onFinish()}
          className="mt-8 inline-flex h-11 items-center gap-2 rounded-md bg-ink px-5 text-[15px] font-medium text-paper hover:opacity-90 disabled:opacity-60"
        >
          {pending ? "Opening…" : "Open Luno"}
          <ArrowRightIcon className="size-4" strokeWidth={2} />
        </button>
      </section>
    )
  }

  const figures = [
    { label: "Documents read", value: sum.documents },
    { label: "Passages searchable", value: sum.embedded },
    { label: "People recognised", value: list?.people ?? 0 },
    { label: "Places read", value: places.filter((s) => s.backfill_done).length },
  ]
  const questions = sample ? SAMPLE_QUESTIONS : QUESTIONS

  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
        <section className="motion-safe:animate-rise-in">
          <div className="flex items-center gap-3">
            <LunoMark size="lg" />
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
            {done ? "Luno is ready." : "Luno is reading, newest first."}
          </h1>
          <p className="mt-3 max-w-[60ch] text-[15px] leading-relaxed text-ink-2">
            {done
              ? "It has read everything it was given and made it searchable. New messages and edits keep syncing in the background."
              : "It keeps each document’s permissions as it reads, so everyone only ever gets answers from what they can open."}
          </p>

          <div className="mt-10 grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <div className="space-y-8">
              <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-rule bg-rule">
                {figures.map((c) => (
                  <div key={c.label} className="bg-paper-raised px-4 py-4">
                    <dt className="text-xs text-ink-3">{c.label}</dt>
                    <dd className="mt-1 text-[1.75rem] leading-none font-semibold tracking-[-0.02em] text-ink tabular-nums">
                      {c.value.toLocaleString("en-US")}
                    </dd>
                  </div>
                ))}
              </dl>

              <div>
                <p className="mb-3 font-mono text-[11px] tracking-[0.06em] text-ink-3 uppercase">
                  Tools
                </p>
                <ul className="space-y-3">
                  {connections.map((c) => (
                    <li key={c.provider} className="flex items-center gap-3">
                      {isConnectorId(c.provider) ? <LogoTile id={c.provider} size="sm" /> : null}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-3 text-[13px]">
                          <span className="font-medium">{c.name}</span>
                          <span className="font-mono text-[11px] text-ink-3 tabular-nums">
                            {c.status === "error"
                              ? "Needs attention"
                              : count(c.documents, "document")}
                          </span>
                        </div>
                        <div
                          className="mt-1.5 h-1 overflow-hidden rounded-full bg-rule"
                          role="progressbar"
                          aria-label={`${c.name} sync`}
                          aria-valuenow={percent(c.syncing ? c.progress : 1)}
                          aria-valuemin={0}
                          aria-valuemax={100}
                        >
                          <div
                            className={cn(
                              "h-full rounded-full transition-[width] duration-300",
                              c.status === "error" ? "bg-signal" : "bg-ink",
                            )}
                            style={{ width: `${percent(c.syncing ? c.progress : 1)}%` }}
                          />
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="flex min-h-[420px] flex-col rounded-lg border border-rule bg-paper-raised">
              <div className="flex items-center justify-between border-b border-rule px-4 py-3">
                <p className="text-[13px] font-semibold">What Luno has read</p>
                <p className="font-mono text-[11px] text-ink-3 tabular-nums">
                  {count(feed.length, "event")}
                </p>
              </div>
              <ol className="flex-1 space-y-0 overflow-hidden px-4 py-2" aria-live="off">
                <AnimatePresence initial={false}>
                  {feed.slice(0, 14).map((f) => (
                    <m.li
                      key={f.key}
                      layout
                      initial={{ opacity: 0, y: -8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.28, ease: [0.2, 0.7, 0.2, 1] }}
                      className="flex items-start gap-3 border-b border-rule py-2.5 text-[13px] last:border-b-0"
                    >
                      <span
                        className={cn(
                          "mt-0.5 w-20 shrink-0 font-mono text-[10px] tracking-[0.06em] uppercase",
                          f.tone === "signal"
                            ? "text-signal"
                            : f.tone === "ok"
                              ? "text-ok"
                              : "text-ink-3",
                        )}
                      >
                        {f.label}
                      </span>
                      {isConnectorId(f.provider) ? (
                        <span
                          aria-hidden
                          className="mt-0.5 inline-flex size-3.5 shrink-0 [&_svg]:size-3.5"
                        >
                          <ConnectorLogo id={f.provider} />
                        </span>
                      ) : null}
                      <span className="min-w-0 break-words text-ink-2">{f.text}</span>
                    </m.li>
                  ))}
                </AnimatePresence>
                {!feed.length ? (
                  <li className="py-2.5 text-[13px] text-ink-3">
                    Starting with the newest messages and documents…
                  </li>
                ) : null}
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
                      {sample
                        ? "These have answers in what Luno just read."
                        : "Or ask anything about what it read."}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => onFinish()}
                    className="inline-flex h-11 shrink-0 items-center gap-2 rounded-md bg-ink px-5 text-[15px] font-medium text-paper shadow-[0_8px_20px_-10px_rgb(21_20_18/0.5)] hover:opacity-90 disabled:opacity-60"
                  >
                    {pending ? "Opening…" : "Open Luno"}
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
            ) : (
              <p className="mt-8 text-[13px] text-ink-3">
                You can open Luno now; it answers from what it has read so far.{" "}
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => onFinish()}
                  className="text-ink underline decoration-rule-strong underline-offset-4 hover:decoration-signal disabled:opacity-60"
                >
                  Open Luno
                </button>
              </p>
            )}
          </AnimatePresence>
        </section>
      </MotionConfig>
    </LazyMotion>
  )
}
