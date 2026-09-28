"use client"

import { CheckIcon, LockIcon, UsersIcon } from "lucide-react"
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m } from "motion/react"
import { useRef, useState, type ReactNode } from "react"

import { cn } from "@/lib/utils"

import type { Person } from "./demo-data"
import { DemoWindow, PaneLabel, Playback, WindowTitle } from "./demos/chrome"
import {
  answerOf,
  askers,
  canAsk,
  channelMembers,
  check,
  citeNumbers,
  groupsOf,
  lensAt,
  lensEnd,
  question,
  readersOf,
  sources,
  type Place,
  type Run,
} from "./demos/lens/lens-script"
import { usePlayhead } from "./demos/use-playhead"
import type { Status } from "./live-demo/timeline"
import { ToolIcon } from "./live-demo/tool-icon"
import { PersonAvatar } from "./primitives"

const ease = [0.2, 0.7, 0.2, 1] as const

const places: { value: Place; label: string; detail: string }[] = [
  { value: "dm", label: "A DM with Luno", detail: "Only the asker reads the answer" },
  { value: "channel", label: "#deal-acme", detail: "Tom, Marcus and Dana all read it" },
]

const first = (p: Person) => p.name.split(" ")[0]

function names(list: string[]) {
  if (list.length <= 1) return list.join("")
  return `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`
}

/**
 * The permission check, run in the open. Pick who is asking and where; Luno works
 * out who will read the answer, checks every candidate source against every reader,
 * and answers only from what passed. Anything that fails is never read.
 */
export function PermissionLens() {
  const root = useRef<HTMLDivElement>(null)
  const [asker, setAsker] = useState<Person>(askers[0])
  const [place, setPlace] = useState<Place>("dm")

  const readers = readersOf(place, asker)
  const verdicts = check(readers)
  const answer = answerOf(place, asker)
  const cites = citeNumbers(answer)
  const playhead = usePlayhead(root, lensEnd(answer))
  const f = lensAt(playhead.t, answer)

  function pickPlace(next: Place) {
    setPlace(next)
    // Sam isn’t in #deal-acme, so can’t ask there.
    if (!canAsk(next, asker)) setAsker(askers[0])
    playhead.restart()
  }

  function pickAsker(next: Person) {
    setAsker(next)
    playhead.restart()
  }

  const used = verdicts.filter((v) => v.open).length

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <div ref={root}>
          <DemoWindow
            bar={
              <>
                <WindowTitle>Permission check</WindowTitle>
                <Playback
                  playhead={playhead}
                  name="the permission check"
                  doneLabel={`Built from ${used} of ${sources.length}`}
                />
              </>
            }
          >
            <div className="grid lg:grid-cols-[17rem_minmax(0,1fr)]">
              <div className="border-b border-rule bg-paper p-4 lg:border-r lg:border-b-0">
                <PaneLabel>Asked in</PaneLabel>
                <div
                  role="group"
                  aria-label="Where the question is asked"
                  className="mt-2.5 grid gap-1.5"
                >
                  {places.map((p) => (
                    <Choice
                      key={p.value}
                      pressed={place === p.value}
                      onClick={() => pickPlace(p.value)}
                      mark={
                        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-[5px] bg-paper-sunken text-ink-2">
                          {p.value === "dm" ? (
                            <LockIcon aria-hidden className="size-3.5" strokeWidth={2} />
                          ) : (
                            <UsersIcon aria-hidden className="size-3.5" strokeWidth={2} />
                          )}
                        </span>
                      }
                      label={p.label}
                      detail={p.detail}
                    />
                  ))}
                </div>
                <PaneLabel className="mt-5">Asked by</PaneLabel>
                <div role="group" aria-label="Who is asking" className="mt-2.5 grid gap-1.5">
                  {askers.map((person) => {
                    const outside = !canAsk(place, person)
                    return (
                      <Choice
                        key={person.name}
                        pressed={asker === person}
                        disabled={outside}
                        onClick={() => pickAsker(person)}
                        mark={<PersonAvatar person={person} />}
                        label={person.name}
                        detail={outside ? "Not in #deal-acme" : person.role}
                      />
                    )
                  })}
                </div>
              </div>

              <div className="min-w-0 p-4 sm:p-6">
                <p className="text-[15px]">
                  <span className="mr-2 font-mono text-[11px] tracking-[0.06em] text-ink-3 uppercase">
                    Question
                  </span>
                  {question}
                </p>

                <ol className="mt-5" aria-label="What Luno checks">
                  <Stage n={1} title="Who reads the answer" status={f.stages[0]}>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <span className="flex gap-1">
                        {readers.map((r) => (
                          <PersonAvatar key={r.name} person={r} size="sm" />
                        ))}
                      </span>
                      <p className="text-[13px] text-ink-2">
                        {place === "dm" ? (
                          <>
                            Only {first(asker)}. {first(asker)} can open{" "}
                            {groupsOf(asker).map((g, i, all) => (
                              <span key={g}>
                                <span className="rounded-[3px] bg-paper-sunken px-1 font-mono text-[11px] whitespace-nowrap text-ink">
                                  {g}
                                </span>
                                {i < all.length - 1 ? " " : ""}
                              </span>
                            ))}
                          </>
                        ) : (
                          <>
                            {names(channelMembers.map(first))} all read it, so a source must be open
                            to all three.
                          </>
                        )}
                      </p>
                    </div>
                  </Stage>

                  <Stage n={2} title="What every reader can open" status={f.stages[1]}>
                    <ul className="divide-y divide-rule border-y border-rule">
                      {sources.map((s, i) => {
                        const v = verdicts[i]
                        const decided = i < f.checked
                        const checking = !decided && i === f.checked && f.stages[1] === "active"
                        return (
                          <li
                            key={s.key}
                            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2 text-[13px]"
                          >
                            <span
                              className={cn(
                                "flex min-w-0 items-center gap-2 transition-opacity duration-300",
                                decided && !v.open && "opacity-50",
                              )}
                            >
                              <ToolIcon tool={s.tool} className="size-3.5" />
                              <span className="truncate">{s.title}</span>
                              <span className="hidden shrink-0 text-xs text-ink-3 sm:inline">
                                · {s.audience}
                              </span>
                            </span>
                            <AnimatePresence mode="wait" initial={false}>
                              <m.span
                                key={
                                  decided
                                    ? `${s.key}-${v.open}-${v.blocked.join()}`
                                    : checking
                                      ? "checking"
                                      : "wait"
                                }
                                initial={{ opacity: 0, scale: 0.92 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.92 }}
                                transition={{ duration: 0.16 }}
                                className={cn(
                                  "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-mono text-[11px] whitespace-nowrap",
                                  decided && v.open && "bg-ok/10 text-ok",
                                  decided && !v.open && "text-ink-3",
                                  !decided && "text-ink-3",
                                )}
                              >
                                {decided ? (
                                  v.open ? (
                                    <>
                                      <CheckIcon aria-hidden className="size-3" strokeWidth={2.5} />
                                      Used as {cites.get(s.key)}
                                    </>
                                  ) : (
                                    <>
                                      <LockIcon aria-hidden className="size-3" strokeWidth={2} />
                                      {names(v.blocked)} can’t open · not read
                                    </>
                                  )
                                ) : checking ? (
                                  <span className="shimmer-text">Checking…</span>
                                ) : (
                                  "·"
                                )}
                              </m.span>
                            </AnimatePresence>
                          </li>
                        )
                      })}
                    </ul>
                  </Stage>

                  <Stage n={3} title="The answer" status={f.stages[2]} last>
                    <div className="min-h-24 rounded-md border border-rule bg-paper px-4 py-3">
                      {f.answerChars > 0 ? (
                        <p aria-live="polite" className="text-[15px] leading-relaxed">
                          <Streamed
                            answer={answer}
                            chars={f.answerChars}
                            cites={cites}
                            streaming={f.streaming}
                          />
                        </p>
                      ) : (
                        <p className="text-[13px] text-ink-3">Waiting for the check to finish.</p>
                      )}
                    </div>
                    <p className="mt-2.5 text-xs leading-relaxed text-ink-3">
                      Built from {used} of {sources.length} sources, checked inside the search
                      before anything was read.{" "}
                      {place === "dm"
                        ? `${first(asker)} sees the answer, never what was left out.`
                        : "Everyone in #deal-acme sees the same answer, and none of them sees what was left out."}
                    </p>
                  </Stage>
                </ol>
              </div>
            </div>
          </DemoWindow>
        </div>
      </MotionConfig>
    </LazyMotion>
  )
}

function Choice({
  pressed,
  disabled = false,
  onClick,
  mark,
  label,
  detail,
}: {
  pressed: boolean
  disabled?: boolean
  onClick: () => void
  mark: ReactNode
  label: string
  detail: string
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex items-center gap-3 rounded-md border px-3 py-2 text-left transition-[background-color,border-color,transform,opacity] duration-150 active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100",
        pressed
          ? "border-ink-3 bg-paper-raised"
          : "border-transparent enabled:hover:bg-paper-raised/60",
      )}
    >
      {mark}
      <span className="min-w-0">
        <span className="block truncate text-sm">{label}</span>
        <span className="block truncate text-xs text-ink-3">{detail}</span>
      </span>
    </button>
  )
}

function Stage({
  n,
  title,
  status,
  last = false,
  children,
}: {
  n: number
  title: string
  status: Status
  last?: boolean
  children: ReactNode
}) {
  return (
    <li className={cn("relative flex gap-3", !last && "pb-5")}>
      {!last ? (
        <span
          aria-hidden
          className={cn(
            "absolute top-6 bottom-0 left-[9px] w-px transition-colors duration-500",
            status === "done" ? "bg-ink/25" : "bg-rule",
          )}
        />
      ) : null}
      <span
        className={cn(
          "relative z-10 mt-0.5 inline-flex size-[19px] shrink-0 items-center justify-center rounded-full border transition-colors duration-300",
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
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "text-[13px] font-medium transition-colors",
            status === "pending" ? "text-ink-3" : "text-ink",
          )}
        >
          <span className="mr-1.5 font-mono text-[11px] text-ink-3 tabular-nums">
            {String(n).padStart(2, "0")}
          </span>
          {title}
        </p>
        <AnimatePresence initial={false}>
          {status !== "pending" ? (
            <m.div
              key="body"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              transition={{ duration: 0.28, ease }}
              className="overflow-hidden"
            >
              <div className="pt-2.5">{children}</div>
            </m.div>
          ) : null}
        </AnimatePresence>
      </div>
    </li>
  )
}

/** The answer up to `chars` characters; a citation shows once the text before it has. */
function Streamed({
  answer,
  chars,
  cites,
  streaming,
}: {
  answer: Run[]
  chars: number
  cites: Map<string, number>
  streaming: boolean
}) {
  const offsets = answer.map((_, i) =>
    answer.slice(0, i).reduce((n, r) => n + (typeof r === "string" ? r.length : 0), 0),
  )
  const out: ReactNode[] = []
  for (const [i, run] of answer.entries()) {
    if (offsets[i] >= chars && (typeof run === "string" || offsets[i] > chars)) break
    if (typeof run === "string") {
      out.push(<span key={i}>{run.slice(0, Math.max(0, chars - offsets[i]))}</span>)
    } else {
      out.push(
        <sup key={i} className="ml-px font-mono text-[10px] text-signal">
          {cites.get(run.src)}
        </sup>,
      )
    }
  }
  if (streaming) {
    out.push(
      <span
        key="caret"
        aria-hidden
        className="ml-0.5 inline-block h-[1.05em] w-0.5 translate-y-[0.2em] animate-pulse bg-signal"
      />,
    )
  }
  return out
}
