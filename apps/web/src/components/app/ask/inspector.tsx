"use client"

// “Inside Muse”: what ran on the server for one answer — the six stages with their
// timings and numbers, every source with who can open it, and the audience check.
// It never shows the asker anything their access doesn’t already allow.
import { CheckIcon, LockIcon, MinusIcon, XIcon } from "lucide-react"
import { AnimatePresence, m } from "motion/react"
import { useState } from "react"

import { STAGE_TITLES, type InspectorLine, type ReaderView } from "@/lib/demo/engine/types"
import type { MuseMessage } from "@/lib/demo/store"
import { fmtDate } from "@/lib/demo/time"
import { cn } from "@/lib/utils"

import { AppIcon } from "../common/logos"
import { Avatar } from "../common/person"

function formatMs(ms: number) {
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`
}

type Tab = "reasoning" | "sources" | "access"

export function Inspector({
  message,
  onClose,
}: {
  message: MuseMessage | null
  onClose?: () => void
}) {
  const [tab, setTab] = useState<Tab>("reasoning")

  if (!message) {
    return (
      <div className="flex h-full flex-col">
        <Header onClose={onClose} status={null} />
        <div className="flex flex-1 items-center justify-center p-8 text-center">
          <p className="max-w-[26ch] text-[13px] leading-relaxed text-ink-3">
            Ask something. Every stage Muse runs for the answer shows up here as it happens.
          </p>
        </div>
      </div>
    )
  }

  const stages = message.stages
  const total = stages.reduce((a, s) => a + (s?.status === "done" ? s.stage.ms : 0), 0)
  const done = message.status === "done"

  return (
    <div className="flex h-full min-h-0 flex-col">
      <Header
        onClose={onClose}
        status={
          done
            ? `${formatMs(total)} on our side`
            : message.status === "stopped"
              ? "Stopped"
              : "live"
        }
      />
      <div
        role="tablist"
        aria-label="Inside Muse"
        className="flex shrink-0 gap-4 border-b border-rule px-4"
      >
        {(["reasoning", "sources", "access"] as const).map((t) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn(
              "relative h-10 text-[13px] capitalize transition-colors",
              tab === t
                ? "text-ink after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-signal"
                : "text-ink-3 hover:text-ink",
            )}
          >
            {t}
            {t === "sources" && message.sources.length ? (
              <span className="ml-1.5 font-mono text-[10px] text-ink-3">
                {message.sources.length}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      <div className="scrollbar-hidden min-h-0 flex-1 overflow-y-auto">
        {tab === "reasoning" ? (
          <div className="px-4 py-4">
            <p className="mb-4 text-xs leading-relaxed text-ink-3">
              What ran for “{message.question}”. Only you see this panel.
            </p>
            <ol className="relative">
              {stages.map((s, i) => {
                const status = s?.status ?? "pending"
                const title = s
                  ? STAGE_TITLES[s.stage.key]
                  : STAGE_TITLES[
                      (["understand", "access", "search", "rank", "write", "act"] as const)[i]
                    ]
                const last = i === stages.length - 1
                return (
                  <li key={i} className="relative flex gap-3 pb-5">
                    {!last ? (
                      <span
                        aria-hidden
                        className={cn(
                          "absolute top-5 bottom-0 left-[9px] w-px",
                          status === "done" ? "bg-ink/25" : "bg-rule",
                        )}
                      />
                    ) : null}
                    <StageMark status={status} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-3">
                        <span
                          className={cn(
                            "text-[13px] font-medium",
                            status === "pending" ? "text-ink-3" : "text-ink",
                          )}
                        >
                          <span className="mr-1.5 font-mono text-[11px] text-ink-3 tabular-nums">
                            {String(i + 1).padStart(2, "0")}
                          </span>
                          {title}
                        </span>
                        <span className="font-mono text-[11px] text-ink-3 tabular-nums">
                          {status === "done" && s
                            ? formatMs(s.stage.ms)
                            : status === "active"
                              ? "…"
                              : ""}
                        </span>
                      </div>
                      <AnimatePresence initial={false}>
                        {s && status !== "pending" ? (
                          <m.div
                            key="body"
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: "auto", opacity: 1 }}
                            transition={{ duration: 0.25, ease: [0.2, 0.7, 0.2, 1] }}
                            className="overflow-hidden"
                          >
                            <div className="space-y-1.5 pt-2">
                              {s.stage.lines.map((line, li) => (
                                <Line key={li} line={line} settled={status === "done"} />
                              ))}
                            </div>
                          </m.div>
                        ) : null}
                      </AnimatePresence>
                    </div>
                  </li>
                )
              })}
            </ol>
          </div>
        ) : tab === "sources" ? (
          <div className="px-4 py-4">
            {message.sources.length === 0 ? (
              <p className="text-[13px] text-ink-3">No sources were used for this answer.</p>
            ) : (
              <ol className="space-y-3">
                {message.sources.map((s) => (
                  <li key={s.id} className="rounded-md border border-rule bg-paper-raised">
                    <div className="flex items-center gap-2 border-b border-rule px-3 py-2 font-mono text-[11px] text-ink-3">
                      <span className="text-signal tabular-nums">{s.n}</span>
                      <AppIcon app={s.app} className="size-3.5" />
                      <span className="truncate">{s.location}</span>
                    </div>
                    <div className="px-3 py-2.5">
                      <a
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[13px] font-medium hover:underline"
                      >
                        {s.title}
                      </a>
                      <p className="mt-1.5 text-xs leading-relaxed text-ink-2">“{s.quote}”</p>
                      <p className="mt-2 font-mono text-[10px] text-ink-3">
                        {s.author} · {fmtDate(s.date)}
                      </p>
                      <p className="mt-1 flex items-center gap-1 font-mono text-[10px] text-ink-3">
                        <LockIcon className="size-2.5" strokeWidth={2} />
                        {s.audience}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        ) : (
          <AccessTab message={message} />
        )}
      </div>
    </div>
  )
}

function Header({ status, onClose }: { status: string | null; onClose?: () => void }) {
  return (
    <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-rule px-4">
      <span className="text-[13px] font-semibold">Inside Muse</span>
      <span className="flex items-center gap-2">
        {status === "live" ? (
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-signal">
            <span className="live-dot size-1.5 rounded-full bg-signal" />
            Live
          </span>
        ) : status ? (
          <span className="font-mono text-[11px] text-ink-3 tabular-nums">{status}</span>
        ) : null}
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Inside Muse"
            className="inline-flex size-7 items-center justify-center rounded-md text-ink-3 hover:bg-paper-sunken hover:text-ink"
          >
            <XIcon className="size-3.5" />
          </button>
        ) : null}
      </span>
    </div>
  )
}

function StageMark({ status }: { status: "pending" | "active" | "done" }) {
  return (
    <span
      className={cn(
        "relative z-10 mt-px inline-flex size-[19px] shrink-0 items-center justify-center rounded-full border transition-colors duration-300",
        status === "done" && "border-ink bg-ink text-paper",
        status === "active" && "border-signal bg-paper-raised text-signal",
        status === "pending" && "border-rule-strong bg-paper",
      )}
    >
      {status === "done" ? (
        <CheckIcon aria-hidden className="size-3" strokeWidth={3} />
      ) : status === "active" ? (
        <span className="live-dot size-1.5 rounded-full bg-signal" />
      ) : null}
    </span>
  )
}

function Line({ line, settled }: { line: InspectorLine; settled: boolean }) {
  switch (line.kind) {
    case "kv":
      return (
        <div className="grid grid-cols-[6.5rem_1fr] gap-2 text-xs leading-5">
          <span className="text-ink-3">{line.k}</span>
          <span className="text-ink-2">{line.v}</span>
        </div>
      )
    case "note":
      return (
        <p
          className={cn(
            "text-xs leading-5",
            line.tone === "signal" && "text-signal",
            line.tone === "ok" && "text-ok",
            line.tone === "muted" && "text-ink-3",
            !line.tone && "text-ink-2",
          )}
        >
          {line.text}
        </p>
      )
    case "count":
      return (
        <div>
          <div className="grid grid-cols-3 gap-2">
            {line.items.map((item) => (
              <div
                key={item.label}
                className="rounded-md border border-rule bg-paper-raised px-2 py-1.5"
              >
                <div className="font-mono text-[15px] leading-5 text-ink tabular-nums">
                  {settled ? item.n : "…"}
                </div>
                <div className="text-[11px] text-ink-3">{item.label}</div>
              </div>
            ))}
          </div>
          <p
            className={cn(
              "mt-1.5 font-mono text-[11px] text-ink-2 transition-opacity",
              !settled && "opacity-0",
            )}
          >
            → {line.result}
          </p>
        </div>
      )
    case "score":
      return (
        <div className="grid grid-cols-[minmax(0,1fr)_4.5rem_2rem] items-center gap-2 text-xs leading-5">
          <span
            className={cn(
              "flex min-w-0 items-center gap-1.5",
              line.used ? "text-ink-2" : "text-ink-3",
            )}
          >
            <AppIcon app={line.app} className="size-3" />
            <span className="truncate">{line.label}</span>
          </span>
          <span className="h-1 overflow-hidden rounded-full bg-rule">
            <span
              className={cn(
                "block h-full rounded-full transition-[width] duration-500 ease-out",
                line.used ? "bg-ink" : "bg-ink-3/50",
              )}
              style={{ width: `${Math.round(line.score * (settled ? 100 : 40))}%` }}
            />
          </span>
          <span className="text-right font-mono text-[11px] text-ink-3 tabular-nums">
            {line.score.toFixed(2)}
          </span>
        </div>
      )
  }
}

function AccessTab({ message }: { message: MuseMessage }) {
  const access = message.access
  const readers: ReaderView[] = message.meta?.readers ?? []
  if (!access) {
    return (
      <p className="px-4 py-4 text-[13px] text-ink-3">
        The access check appears when the answer is done.
      </p>
    )
  }
  const many = readers.length > 6
  return (
    <div className="space-y-5 px-4 py-4">
      <div>
        <p className="text-[13px] font-medium">Who reads this answer</p>
        <p className="mt-1 text-xs leading-relaxed text-ink-3">
          {readers.length === 1
            ? `${message.meta?.preview ? readers[0].name : "Only you"}. Every source had to be open to ${message.meta?.preview ? "them" : "you"} in the tool it came from.`
            : `${readers.length} people${readers.some((r) => r.company) ? `, ${readers.filter((r) => r.company).length} from outside the company` : ""}. A source is used only if every one of them can open it.`}
        </p>
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {readers.slice(0, 18).map((r) => (
            <li
              key={r.id}
              className="flex items-center gap-1.5 rounded-full border border-rule py-0.5 pr-2 pl-0.5 text-[11px] text-ink-2"
            >
              <Avatar person={r} size="sm" className="rounded-full" />
              {r.name.split(" ")[0]}
              {r.company ? <span className="text-ink-3">· {r.company}</span> : null}
            </li>
          ))}
        </ul>
      </div>

      <div>
        <p className="text-[13px] font-medium">Sources used, checked against every reader</p>
        {access.checks.length === 0 ? (
          <p className="mt-2 text-xs text-ink-3">None. Muse abstained.</p>
        ) : (
          <ul className="mt-2 divide-y divide-rule rounded-md border border-rule bg-paper-raised">
            {access.checks.map((c) => (
              <li key={c.title} className="flex items-center gap-2 px-3 py-2">
                <span className="w-3 font-mono text-[10px] text-signal tabular-nums">{c.n}</span>
                <AppIcon app={c.app} className="size-3.5" />
                <span className="min-w-0 flex-1 truncate text-xs text-ink-2">{c.title}</span>
                {many ? (
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] text-ok">
                    <CheckIcon className="size-3" strokeWidth={2.5} />
                    all {readers.length}
                  </span>
                ) : (
                  <span className="flex gap-0.5">
                    {c.open.map((open, i) => (
                      <span
                        key={i}
                        title={readers[i]?.name}
                        className={cn(
                          "inline-flex size-4 items-center justify-center rounded-[3px]",
                          open ? "bg-ok/15 text-ok" : "bg-signal-soft text-signal",
                        )}
                      >
                        {open ? (
                          <CheckIcon className="size-2.5" strokeWidth={3} />
                        ) : (
                          <MinusIcon className="size-2.5" strokeWidth={3} />
                        )}
                      </span>
                    ))}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {access.excluded.length ? (
        <div>
          <p className="text-[13px] font-medium text-signal">
            Left out for {message.meta?.asker.name.split(" ")[0]}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-ink-3">
            You see these because you’re an admin previewing their view. They were filtered before
            anything was read, and the answer never mentions them.
          </p>
          <ul className="mt-2 space-y-1.5">
            {access.excluded.map((e) => (
              <li
                key={e.title}
                className="rounded-md border border-signal/25 bg-signal-soft/40 px-3 py-2"
              >
                <p className="flex items-center gap-2 text-xs font-medium text-ink">
                  <AppIcon app={e.app} className="size-3.5" />
                  {e.title}
                </p>
                <p className="mt-0.5 font-mono text-[10px] text-ink-3">{e.why}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
