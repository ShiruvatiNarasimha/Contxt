import {
  ArrowUpIcon,
  CheckIcon,
  ChevronDownIcon,
  LockIcon,
  RotateCcwIcon,
  UsersIcon,
} from "lucide-react"
import { AnimatePresence, m } from "motion/react"
import type { ReactNode, Ref, UIEventHandler } from "react"

import { cn } from "@/lib/utils"

import { Cite } from "../cite"
import { Mention, MessageMeta, MuseAvatar, PersonAvatar } from "../primitives"
import type { Action, Block, DemoSource, Scenario, Step } from "./scenarios"
import { runText, type Frame, type Status } from "./timeline"
import { ToolIcon } from "./tool-icon"

export type Approval = "idle" | "working" | "done" | "dismissed"

const enter = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.28, ease: [0.2, 0.7, 0.2, 1] as const },
}

export function ChannelHeader({
  scenario,
  onReplay,
}: {
  scenario: Scenario
  onReplay: () => void
}) {
  const { channel, asker } = scenario
  return (
    <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-rule px-4 sm:px-5">
      <div className="flex min-w-0 items-center gap-2.5">
        {channel.dm ? (
          <>
            <MuseAvatar size="sm" />
            <span className="text-[15px] font-semibold">Muse</span>
          </>
        ) : (
          <span className="truncate text-[15px] font-semibold">
            <span className="font-normal text-ink-3">#</span> {channel.name}
          </span>
        )}
        <span className="hidden items-center gap-1 text-xs text-ink-3 sm:inline-flex">
          <UsersIcon aria-hidden className="size-3" strokeWidth={2} />
          {channel.members}
        </span>
      </div>
      <div className="flex items-center gap-3">
        <span className="hidden items-center gap-2 text-xs text-ink-3 md:inline-flex">
          Signed in as
          <PersonAvatar person={asker} size="sm" />
          <span className="text-ink-2">{asker.name}</span>
        </span>
        <button
          type="button"
          onClick={onReplay}
          aria-label="Replay this conversation"
          className="inline-flex size-8 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-paper-sunken hover:text-ink"
        >
          <RotateCcwIcon className="size-3.5" strokeWidth={2} />
        </button>
      </div>
    </div>
  )
}

export function Messages({
  scenario,
  frame,
  approval,
  stepsOpen,
  workedSeconds,
  onToggleSteps,
  onApprove,
  onDismiss,
  scrollRef,
  onScroll,
}: {
  scenario: Scenario
  frame: Frame
  approval: Approval
  stepsOpen: boolean
  workedSeconds: string
  onToggleSteps: () => void
  onApprove: () => void
  onDismiss: () => void
  scrollRef: Ref<HTMLDivElement>
  onScroll: UIEventHandler<HTMLDivElement>
}) {
  const firstName = scenario.asker.name.split(" ")[0]
  return (
    <div
      ref={scrollRef}
      onScroll={onScroll}
      className="scrollbar-hidden min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-5"
    >
      <div className="mb-5 flex items-center gap-3 font-mono text-[11px] text-ink-3" aria-hidden>
        <span className="h-px flex-1 bg-rule" />
        Today
        <span className="h-px flex-1 bg-rule" />
      </div>

      <ol className="space-y-5">
        {scenario.history.map((message) => (
          <li key={message.text} className="flex gap-3">
            <PersonAvatar person={message.author} />
            <div className="min-w-0">
              <MessageMeta name={message.author.name} time={message.time} />
              <p className="mt-0.5 text-sm leading-relaxed text-ink-2">{message.text}</p>
            </div>
          </li>
        ))}

        <AnimatePresence initial={false}>
          {frame.sent ? (
            <m.li key="question" {...enter} className="flex gap-3">
              <PersonAvatar person={scenario.asker} />
              <div className="min-w-0">
                <MessageMeta name={scenario.asker.name} time={scenario.time} />
                <p className="mt-0.5 text-sm leading-relaxed">
                  {scenario.question.mention ? (
                    <>
                      <Mention>@Muse</Mention>{" "}
                    </>
                  ) : null}
                  {scenario.question.text}
                </p>
              </div>
            </m.li>
          ) : null}

          {frame.thinking ? (
            <m.li key="answer" {...enter} className="flex gap-3">
              <MuseAvatar />
              <div className="min-w-0 flex-1">
                <MessageMeta name="Muse" time={scenario.time} app />

                <StepList
                  steps={scenario.steps}
                  status={frame.steps}
                  collapsed={frame.stepsCollapsed && !stepsOpen}
                  canToggle={frame.stepsCollapsed}
                  open={stepsOpen}
                  summary={`Worked for ${workedSeconds} s · ${scenario.worked}`}
                  onToggle={onToggleSteps}
                />

                {frame.answerChars > 0 ? (
                  <Answer
                    blocks={scenario.answer}
                    chars={frame.answerChars}
                    streaming={frame.streaming}
                    sources={scenario.sources}
                    idPrefix={`demo-${scenario.id}`}
                  />
                ) : null}

                <AnimatePresence>
                  {frame.answerDone && scenario.sources.length > 0 ? (
                    <m.ol
                      key="sources"
                      {...enter}
                      className="mt-3.5 space-y-1 border-l border-rule pl-3"
                    >
                      {scenario.sources.map((source, i) => (
                        <li
                          key={source.title}
                          id={`demo-${scenario.id}-src-${i + 1}`}
                          className="flex min-w-0 scroll-mt-32 items-center gap-2 font-mono text-xs leading-5 text-ink-3"
                        >
                          <span className="w-2 text-signal tabular-nums">{i + 1}</span>
                          <ToolIcon tool={source.icon} className="size-3" />
                          <span className="truncate">{source.title}</span>
                        </li>
                      ))}
                    </m.ol>
                  ) : null}
                </AnimatePresence>

                <AnimatePresence>
                  {frame.actionVisible && scenario.action ? (
                    <ActionCard
                      key="action"
                      action={scenario.action}
                      approval={approval}
                      approver={firstName}
                      onApprove={onApprove}
                      onDismiss={onDismiss}
                    />
                  ) : null}
                </AnimatePresence>

                {frame.answerDone ? (
                  <p className="mt-3 flex items-center gap-1.5 font-mono text-[11px] text-ink-3">
                    <LockIcon aria-hidden className="size-3" strokeWidth={2} />
                    Answered only from sources {firstName} can open
                  </p>
                ) : null}
              </div>
            </m.li>
          ) : null}
        </AnimatePresence>
      </ol>
    </div>
  )
}

export function StepList({
  steps,
  status,
  collapsed,
  canToggle,
  open,
  summary,
  onToggle,
}: {
  steps: Step[]
  status: Status[]
  collapsed: boolean
  canToggle: boolean
  open: boolean
  summary: string
  onToggle: () => void
}) {
  return (
    <div className="mt-1.5">
      {canToggle ? (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="inline-flex items-center gap-1.5 rounded-sm font-mono text-xs text-ink-3 transition-colors hover:text-ink"
        >
          <CheckIcon aria-hidden className="size-3 text-ok" strokeWidth={2.5} />
          {summary}
          <ChevronDownIcon
            aria-hidden
            className={cn("size-3 transition-transform duration-200", open && "rotate-180")}
            strokeWidth={2}
          />
        </button>
      ) : null}

      <AnimatePresence initial={false}>
        {!collapsed ? (
          <m.ul
            key="steps"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.2, 0.7, 0.2, 1] }}
            className={cn("space-y-1.5 overflow-hidden", canToggle && "mt-2")}
          >
            {steps.map((step, i) =>
              status[i] === "pending" ? null : (
                <m.li
                  key={step.label}
                  initial={{ opacity: 0, x: -4 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.22 }}
                  className="flex min-w-0 items-start gap-2 font-mono text-xs leading-5"
                >
                  <StepMark status={status[i]} />
                  <span className="min-w-0">
                    <span className={status[i] === "active" ? "shimmer-text" : "text-ink-2"}>
                      {step.label}
                    </span>
                    {step.tools ? (
                      <span className="ml-2 inline-flex translate-y-[2px] gap-1">
                        {step.tools.map((tool) => (
                          <ToolIcon key={tool} tool={tool} className="size-3" />
                        ))}
                      </span>
                    ) : null}
                    {status[i] === "done" ? (
                      <m.span
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="text-ink-3"
                      >
                        {" "}
                        — {step.done}
                      </m.span>
                    ) : null}
                  </span>
                </m.li>
              ),
            )}
          </m.ul>
        ) : null}
      </AnimatePresence>
    </div>
  )
}

function StepMark({ status }: { status: Status }) {
  if (status === "done") {
    return (
      <span className="mt-[5px] inline-flex size-2.5 shrink-0 items-center justify-center">
        <CheckIcon aria-hidden className="size-3 text-ok" strokeWidth={2.5} />
      </span>
    )
  }
  return (
    <span className="mt-[7px] inline-flex size-2.5 shrink-0 items-center justify-center">
      <span className="live-dot size-1.5 rounded-full bg-signal text-signal" />
    </span>
  )
}

/** Renders the answer up to `chars` characters; citations appear once the text before them has. */
export function Answer({
  blocks,
  chars,
  streaming,
  sources,
  idPrefix,
}: {
  blocks: Block[]
  chars: number
  streaming: boolean
  sources: DemoSource[]
  idPrefix: string
}) {
  let remaining = chars
  let caretPlaced = false

  const caret = (
    <span
      key="caret"
      aria-hidden
      className="ml-0.5 inline-block h-[1.05em] w-[2px] translate-y-[0.2em] animate-pulse bg-signal"
    />
  )

  const rendered: { kind: Block["kind"]; node: ReactNode }[] = []
  for (const block of blocks) {
    if (remaining <= 0) break
    const parts: ReactNode[] = []
    for (const [ri, run] of block.runs.entries()) {
      // Reaching a citation means every character before it is already visible.
      if (typeof run === "object" && "cite" in run) {
        parts.push(
          <Cite
            key={`c${ri}`}
            n={run.cite}
            source={sources[run.cite - 1]}
            targetId={`${idPrefix}-src-${run.cite}`}
          />,
        )
        continue
      }
      const text = runText(run)
      const shown = text.slice(0, remaining)
      remaining -= text.length
      parts.push(
        typeof run === "object" ? (
          <strong key={`s${ri}`} className="font-semibold">
            {shown}
          </strong>
        ) : (
          <span key={`t${ri}`}>{shown}</span>
        ),
      )
      if (remaining <= 0) break
    }
    if (streaming && remaining <= 0 && !caretPlaced) {
      parts.push(caret)
      caretPlaced = true
    }
    rendered.push({ kind: block.kind, node: parts })
  }

  // Group consecutive list items into one <ul>.
  const out: ReactNode[] = []
  let list: ReactNode[] = []
  const flush = () => {
    if (list.length) {
      out.push(
        <ul key={`ul${out.length}`} className="space-y-1.5">
          {list}
        </ul>,
      )
      list = []
    }
  }
  for (const [i, item] of rendered.entries()) {
    if (item.kind === "li") {
      list.push(
        <li key={i} className="relative pl-4">
          <span
            aria-hidden
            className="absolute top-[0.6em] left-0.5 size-1 rounded-full bg-ink-3"
          />
          {item.node}
        </li>,
      )
    } else {
      flush()
      out.push(<p key={i}>{item.node}</p>)
    }
  }
  flush()

  return <div className="mt-2 space-y-2.5 text-sm leading-relaxed">{out}</div>
}

function ActionCard({
  action,
  approval,
  approver,
  onApprove,
  onDismiss,
}: {
  action: Action
  approval: Approval
  approver: string
  onApprove: () => void
  onDismiss: () => void
}) {
  const settled = approval === "done" || approval === "dismissed"
  return (
    <m.div
      initial={{ opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 380, damping: 30 }}
      className="mt-4 overflow-hidden rounded-lg border border-rule bg-paper-raised shadow-[0_1px_2px_rgb(21_20_18/0.05)]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-rule px-3.5 py-2">
        <span className="flex min-w-0 items-center gap-2 text-[13px]">
          <ToolIcon tool={action.tool} />
          <span className="truncate font-medium">{action.title}</span>
          <span className="hidden truncate text-ink-3 sm:inline">· {action.target}</span>
        </span>
        <span className="shrink-0 font-mono text-[10px] tracking-[0.06em] text-ink-3 uppercase">
          {approval === "done" ? "Done" : approval === "dismissed" ? "Dismissed" : "Needs approval"}
        </span>
      </div>
      <p className="mx-3.5 my-3 border-l-2 border-rule-strong pl-3 text-[13px] leading-relaxed text-ink-2">
        {action.preview}
      </p>
      <div className="flex min-h-12 items-center gap-2 border-t border-rule bg-paper px-3.5 py-2">
        <AnimatePresence mode="wait" initial={false}>
          {settled ? (
            <m.p
              key="settled"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              className={cn(
                "flex items-center gap-1.5 text-[13px]",
                approval === "done" ? "text-ok" : "text-ink-3",
              )}
            >
              {approval === "done" ? (
                <>
                  <CheckIcon aria-hidden className="size-3.5" strokeWidth={2.5} />
                  {action.done} · logged to the audit trail
                </>
              ) : (
                <>Dismissed. Nothing was sent.</>
              )}
            </m.p>
          ) : (
            <m.div key="buttons" exit={{ opacity: 0, y: -4 }} className="flex items-center gap-2">
              <button
                type="button"
                onClick={onApprove}
                disabled={approval === "working"}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-ink px-3 text-[13px] font-medium text-paper transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.97] disabled:opacity-70"
              >
                {approval === "working" ? (
                  <>
                    <span
                      aria-hidden
                      className="size-3 animate-spin rounded-full border-[1.5px] border-paper/40 border-t-paper"
                    />
                    Working…
                  </>
                ) : (
                  <>
                    <ArrowUpIcon aria-hidden className="size-3.5 rotate-45" strokeWidth={2.25} />
                    {action.approve}
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onDismiss}
                disabled={approval === "working"}
                className="inline-flex h-8 items-center rounded-md px-3 text-[13px] text-ink-2 transition-colors hover:bg-paper-sunken hover:text-ink"
              >
                Not now
              </button>
              <span className="ml-1 hidden text-xs text-ink-3 sm:inline">
                Waiting for {approver}
              </span>
            </m.div>
          )}
        </AnimatePresence>
      </div>
    </m.div>
  )
}

export function Composer({
  scenario,
  text,
  typing,
}: {
  scenario: Scenario
  text: string
  typing: boolean
}) {
  const placeholder = scenario.channel.dm ? "Message Muse" : `Message #${scenario.channel.name}`
  return (
    <div
      aria-hidden
      className="flex min-h-11 items-center gap-2 rounded-lg border border-rule-strong bg-paper-raised py-1.5 pr-1.5 pl-3.5 text-sm"
    >
      <span className="min-w-0 flex-1 truncate">
        {text ? (
          <>
            {scenario.question.mention ? <span className="text-signal">@Muse </span> : null}
            {text}
          </>
        ) : (
          <span className="text-ink-3">{placeholder}</span>
        )}
        {typing ? (
          <span className="ml-px inline-block h-[1.1em] w-px translate-y-[0.2em] animate-pulse bg-ink" />
        ) : null}
      </span>
      <span
        className={cn(
          "inline-flex size-8 shrink-0 items-center justify-center rounded-md transition-colors duration-200",
          text ? "bg-ink text-paper" : "bg-paper-sunken text-ink-3",
        )}
      >
        <ArrowUpIcon className="size-4" strokeWidth={2.25} />
      </span>
    </div>
  )
}
