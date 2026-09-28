"use client"

import {
  CheckIcon,
  CircleDashedIcon,
  HistoryIcon,
  LinkIcon,
  LockIcon,
  PlusIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m } from "motion/react"
import { useRef, useState, type ReactNode } from "react"

import { cn } from "@/lib/utils"

import { people } from "../../demo-data"
import { ToolIcon } from "../../live-demo/tool-icon"
import type { Status } from "../../live-demo/timeline"
import { PersonAvatar, Tag } from "../../primitives"
import { DemoWindow, PaneLabel, Playback, WindowTitle } from "../chrome"
import { usePlayhead } from "../use-playhead"
import {
  MEMORY_END,
  STAGES,
  atlasAfter,
  memoryAt,
  momentEnd,
  momentStart,
  moments,
  type Atlas,
  type EntityKind,
  type FactStatus,
  type MemoryFrame,
  type Moment,
  type Note,
} from "./memory-script"

const ease = [0.2, 0.7, 0.2, 1] as const
const enter = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.26, ease },
}

const KIND_LABEL: Record<EntityKind, string> = {
  project: "project",
  person: "person",
  date: "date",
  customer: "customer",
  topic: "topic",
  ticket: "ticket",
}

export function MemoryEngine() {
  const root = useRef<HTMLDivElement>(null)
  const playhead = usePlayhead(root, MEMORY_END)
  // Without motion, the reader steps through moments instead of watching them play.
  const [selected, setSelected] = useState(moments.length - 1)
  const t = playhead.reduced ? momentEnd(selected) : playhead.t
  const f = memoryAt(t)
  const moment = moments[f.active]
  const atlas = atlasAfter(f.remembered)

  function open(i: number) {
    setSelected(i)
    playhead.seek(momentStart(i))
  }

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <div ref={root}>
          <DemoWindow
            bar={
              <>
                <WindowTitle>Memory · Atlas</WindowTitle>
                <Playback
                  playhead={playhead}
                  name="the memory figure"
                  doneLabel={`${moments.length} moments read`}
                />
              </>
            }
          >
            <div className="grid md:grid-cols-[minmax(0,1fr)_18.5rem] lg:h-140 lg:grid-cols-[14.5rem_minmax(0,1fr)_19.5rem]">
              <MomentList frame={f} onOpen={open} />
              <Reading moment={moment} frame={f} />
              <AtlasCard atlas={atlas} fresh={f.remembered} />
            </div>
          </DemoWindow>
        </div>
      </MotionConfig>
    </LazyMotion>
  )
}

function MomentList({ frame, onOpen }: { frame: MemoryFrame; onOpen: (i: number) => void }) {
  return (
    <nav
      aria-label="Moments from Atlas"
      className="min-w-0 border-b border-rule bg-paper md:col-span-2 lg:col-span-1 lg:border-r lg:border-b-0"
    >
      <PaneLabel className="hidden px-4 pt-4 lg:block">Incoming</PaneLabel>
      <ol className="scrollbar-hidden flex gap-1 overflow-x-auto [mask-image:linear-gradient(to_right,black_85%,transparent)] p-2 lg:mt-2 lg:flex-col lg:overflow-visible lg:[mask-image:none] lg:px-2.5 lg:pt-0">
        {moments.map((m, i) => {
          const status = frame.moments[i]
          const active = frame.active === i
          return (
            <li key={m.id} className="shrink-0 lg:shrink">
              <button
                type="button"
                onClick={() => onOpen(i)}
                aria-current={active ? "step" : undefined}
                className={cn(
                  "flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors",
                  active ? "bg-paper-sunken" : "hover:bg-paper-sunken/60",
                )}
              >
                <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-paper-raised ring-1 ring-rule">
                  <ToolIcon tool={m.tool} className="size-3" />
                </span>
                <span className="min-w-0">
                  <span
                    className={cn(
                      "block truncate text-[13px] leading-5 whitespace-nowrap transition-colors",
                      status === "pending" ? "text-ink-3" : "text-ink",
                    )}
                  >
                    {m.label}
                  </span>
                  <span className="flex items-center gap-1.5 font-mono text-[11px] leading-4 text-ink-3">
                    {m.when}
                    <MomentMark status={status} />
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

function MomentMark({ status }: { status: Status }) {
  if (status === "done")
    return <CheckIcon aria-label="read" className="size-3 text-ok" strokeWidth={2.5} />
  if (status === "active")
    return <span aria-label="reading" className="live-dot size-1.5 rounded-full bg-signal" />
  return null
}

function Reading({ moment, frame }: { moment: Moment; frame: MemoryFrame }) {
  const linked = moment.text.filter((span) => typeof span !== "string")
  // For each span, its position among the recognised ones (they light up in order).
  const ordinal = moment.text.map(
    (_, i) => moment.text.slice(0, i).filter((span) => typeof span !== "string").length,
  )

  return (
    <div className="min-w-0 border-b border-rule md:border-b-0 lg:flex lg:min-h-0 lg:flex-col">
      <StageStrip stages={frame.stages} />

      <div className="scrollbar-hidden px-4 pt-4 pb-5 sm:px-5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
        <AnimatePresence mode="wait" initial={false}>
          <m.div
            key={moment.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.24, ease }}
          >
            <article className="rounded-md border border-rule bg-paper px-4 py-3.5">
              <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className="flex min-w-0 items-center gap-2 text-[13px] font-medium">
                  <ToolIcon tool={moment.tool} />
                  <span className="truncate">{moment.source}</span>
                </span>
                <span className="font-mono text-[11px] text-ink-3">{moment.when}</span>
              </header>
              <p className="mt-2.5 flex items-center gap-2 text-xs text-ink-3">
                <PersonAvatar person={moment.author} size="sm" />
                {moment.author.name}
              </p>
              <p className="mt-2 text-sm leading-relaxed">
                {moment.text.map((span, i) => {
                  if (typeof span === "string") return <span key={i}>{span}</span>
                  const on = ordinal[i] < frame.entities
                  return (
                    <span
                      key={i}
                      className={cn(
                        "rounded-[3px] px-0.5 transition-[background-color,box-shadow] duration-300",
                        on ? "bg-paper-sunken ring-1 ring-rule-strong" : "ring-0 ring-transparent",
                      )}
                    >
                      {span.text}
                    </span>
                  )
                })}
              </p>
              <p className="mt-3 flex items-start gap-1.5 border-t border-rule pt-2.5 text-xs leading-relaxed text-ink-3">
                <LockIcon aria-hidden className="mt-0.5 size-3 shrink-0" strokeWidth={2} />
                <span>
                  <span className="text-ink-2">{moment.audience}.</span> What Luno learns here stays
                  visible only to them.
                </span>
              </p>
            </article>

            <Group label="Linked" show={frame.entities > 0}>
              <ul className="flex flex-wrap gap-1.5">
                {linked.slice(0, frame.entities).map((span) => (
                  <m.li
                    key={span.text}
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.2, ease }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-paper-raised py-0.5 pr-2 pl-2.5 text-xs"
                  >
                    {span.entity}
                    <span className="font-mono text-[10px] text-ink-3">
                      {KIND_LABEL[span.kind]}
                    </span>
                  </m.li>
                ))}
              </ul>
            </Group>

            <Group label="Learned" show={frame.facts > 0}>
              <ul className="space-y-1.5">
                {moment.facts.slice(0, frame.facts).map((fact) => (
                  <m.li
                    key={`${fact.predicate}-${fact.value}`}
                    {...enter}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 rounded-md border border-rule bg-paper-raised px-3 py-2"
                  >
                    <p className="min-w-0 text-[13px]">
                      <span className="font-medium">{fact.subject}</span>{" "}
                      <span className="text-ink-3">{fact.predicate}</span>{" "}
                      <span aria-hidden className="text-ink-3">
                        →
                      </span>{" "}
                      <span className="font-medium">{fact.value}</span>
                    </p>
                    <FactTag status={fact.status} />
                    <p className="col-span-2 mt-0.5 truncate font-mono text-[11px] text-ink-3">
                      “{fact.evidence}”
                    </p>
                  </m.li>
                ))}
              </ul>
            </Group>

            <Group label="Reconciled" show={frame.notes > 0}>
              <ul className="space-y-1.5">
                {moment.notes.slice(0, frame.notes).map((note) => (
                  <m.li
                    key={note.text}
                    {...enter}
                    className={cn(
                      "flex items-start gap-2 text-[13px] leading-snug",
                      note.kind === "conflict" ? "text-signal" : "text-ink-2",
                    )}
                  >
                    <NoteIcon kind={note.kind} />
                    <span>
                      {note.struck ? (
                        <>
                          <s className="decoration-signal/70">{note.struck}</s>{" "}
                        </>
                      ) : null}
                      {note.text}
                    </span>
                  </m.li>
                ))}
              </ul>
            </Group>
          </m.div>
        </AnimatePresence>
      </div>
    </div>
  )
}

function StageStrip({ stages }: { stages: Status[] }) {
  return (
    <ol
      aria-label="What Luno is doing"
      className="scrollbar-hidden flex h-11 shrink-0 items-center gap-1 overflow-x-auto border-b border-rule [mask-image:linear-gradient(to_right,black_85%,transparent)] px-4 sm:px-5 md:[mask-image:none]"
    >
      {STAGES.map((stage, i) => {
        const status = stages[i]
        return (
          <li key={stage.key} className="flex shrink-0 items-center gap-1">
            {i > 0 ? (
              <span
                aria-hidden
                className={cn(
                  "h-px w-3 transition-colors duration-300 sm:w-5",
                  status === "pending" ? "bg-rule" : "bg-ink/30",
                )}
              />
            ) : null}
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-mono text-[11px] transition-colors duration-300",
                status === "active" && "bg-signal-soft text-signal",
                status === "done" && "text-ink-2",
                status === "pending" && "text-ink-3",
              )}
            >
              {status === "done" ? (
                <CheckIcon aria-hidden className="size-3 text-ok" strokeWidth={2.5} />
              ) : null}
              {stage.title}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

function Group({ label, show, children }: { label: string; show: boolean; children: ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {show ? (
        <m.section {...enter} className="mt-4" aria-label={label}>
          <PaneLabel className="mb-2">{label}</PaneLabel>
          {children}
        </m.section>
      ) : null}
    </AnimatePresence>
  )
}

function FactTag({ status }: { status: FactStatus }) {
  if (status === "decided" || status === "done") return <Tag tone="ok">{status}</Tag>
  return <Tag>{status}</Tag>
}

function NoteIcon({ kind }: { kind: Note["kind"] }) {
  const cls = "mt-0.5 size-3.5 shrink-0"
  switch (kind) {
    case "new":
      return <PlusIcon aria-hidden className={cn(cls, "text-ink-3")} strokeWidth={2} />
    case "link":
      return <LinkIcon aria-hidden className={cn(cls, "text-ink-3")} strokeWidth={2} />
    case "risk":
      return <TriangleAlertIcon aria-hidden className={cn(cls, "text-ink-2")} strokeWidth={2} />
    case "hold":
      return <CircleDashedIcon aria-hidden className={cn(cls, "text-ink-3")} strokeWidth={2} />
    case "supersede":
      return <HistoryIcon aria-hidden className={cn(cls, "text-ink-2")} strokeWidth={2} />
    case "conflict":
      return <TriangleAlertIcon aria-hidden className={cn(cls, "text-signal")} strokeWidth={2} />
    case "done":
      return <CheckIcon aria-hidden className={cn(cls, "text-ok")} strokeWidth={2.5} />
  }
}

function AtlasCard({ atlas, fresh }: { atlas: Atlas; fresh: number }) {
  return (
    <aside
      aria-label="What Luno knows about Atlas"
      className="flex min-w-0 flex-col bg-paper-raised md:border-l md:border-rule lg:min-h-0"
    >
      <div className="border-b border-rule px-4 pt-4 pb-3.5">
        <div className="flex items-baseline justify-between gap-3">
          <p className="font-serif text-[1.625rem] leading-none tracking-[-0.015em]">Atlas</p>
          <Tag>Project</Tag>
        </div>
        <p className="mt-2 flex items-center gap-1.5 font-mono text-[11px] text-ink-3">
          As {people.tom.name} sees it
        </p>
      </div>

      <dl className="grid grid-cols-[4.75rem_minmax(0,1fr)] gap-x-3 gap-y-2.5 border-b border-rule px-4 py-4 text-[13px]">
        <Field term="Owner" value={atlas.owner} />
        <Field
          term="Launch"
          value={
            atlas.launch ? (
              <>
                {atlas.launch}
                {atlas.was ? (
                  <span className="text-ink-3">
                    {" "}
                    · was <s className="decoration-signal/70">{atlas.was}</s>
                  </span>
                ) : null}
                {atlas.proposed ? (
                  <span className="text-ink-3"> · {atlas.proposed} proposed</span>
                ) : null}
              </>
            ) : undefined
          }
          flash={`${atlas.launch}-${atlas.proposed}`}
        />
        <Field term="Risk" value={atlas.risk} />
        <Field
          term="Promise"
          value={
            atlas.promise ? (
              <span className="inline-flex items-center gap-1.5">
                {atlas.promise.text}
                {atlas.promise.done ? (
                  <CheckIcon aria-label="done" className="size-3 text-ok" strokeWidth={2.5} />
                ) : null}
              </span>
            ) : undefined
          }
          flash={atlas.promise?.done ? "done" : "open"}
        />
      </dl>

      <AnimatePresence initial={false}>
        {atlas.conflict ? (
          <m.p
            {...enter}
            className="mx-4 mt-3.5 flex items-start gap-2 rounded-md bg-signal-soft px-3 py-2 text-xs leading-snug text-signal"
          >
            <TriangleAlertIcon aria-hidden className="mt-px size-3.5 shrink-0" strokeWidth={2} />
            {atlas.conflict}
          </m.p>
        ) : null}
      </AnimatePresence>

      <div className="scrollbar-hidden px-4 pt-4 pb-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
        <PaneLabel>Timeline</PaneLabel>
        {atlas.timeline.length === 0 ? (
          <p className="mt-3 text-xs text-ink-3">
            Nothing yet. Luno hasn’t read anything about Atlas.
          </p>
        ) : (
          <ol className="relative mt-3 ml-1 space-y-2.5 border-l border-rule pl-4">
            {atlas.timeline.map((entry, i) => {
              const latest = i === fresh - 1
              const current = entry.id === "decision"
              return (
                <m.li
                  key={entry.id}
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.3, ease }}
                  className="relative"
                >
                  <m.span
                    aria-hidden
                    initial={{ scale: 0.4 }}
                    animate={{ scale: 1 }}
                    transition={{ type: "spring", stiffness: 520, damping: 22 }}
                    className={cn(
                      "absolute top-1.5 left-[-20.5px] size-2 rounded-full",
                      current ? "bg-signal" : "border border-rule-strong bg-paper-raised",
                    )}
                  />
                  <p className="flex gap-2.5 text-[13px] leading-5">
                    <time className="w-11 shrink-0 font-mono text-[11px] leading-5 text-ink-3 tabular-nums">
                      {entry.date}
                    </time>
                    <span
                      className={cn(latest ? "text-ink" : "text-ink-2", current && "font-medium")}
                    >
                      {entry.text}
                    </span>
                  </p>
                </m.li>
              )
            })}
          </ol>
        )}
      </div>

      <p className="border-t border-rule px-4 py-2.5 font-mono text-[11px] text-ink-3 tabular-nums">
        Built from {atlas.sources} {atlas.sources === 1 ? "source" : "sources"} Tom can open
      </p>
    </aside>
  )
}

function Field({
  term,
  value,
  flash,
}: {
  term: string
  value: ReactNode | undefined
  /** Changes whenever the value does, so the new value arrives with a little motion. */
  flash?: string
}) {
  return (
    <>
      <dt className="text-ink-3">{term}</dt>
      <dd className="min-w-0">
        <AnimatePresence mode="wait" initial={false}>
          <m.span
            key={value === undefined ? "none" : (flash ?? "value")}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease }}
            className={cn("block", value === undefined && "text-ink-3")}
          >
            {value ?? "—"}
          </m.span>
        </AnimatePresence>
      </dd>
    </>
  )
}
