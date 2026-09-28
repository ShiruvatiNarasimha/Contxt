"use client"

import {
  BadgeCheckIcon,
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  CornerDownRightIcon,
  HashIcon,
  LockIcon,
  PanelRightIcon,
  PencilIcon,
  Share2Icon,
  ThumbsDownIcon,
  ThumbsUpIcon,
  TriangleAlertIcon,
} from "lucide-react"
import Link from "next/link"
import { AnimatePresence, m } from "motion/react"
import { useState, type ReactNode } from "react"
import { toast } from "sonner"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card"
import { checkShare, rateAnswer } from "@/lib/answers/actions"
import { updateMessage, type LunoMessage } from "@/lib/answers/store"
import type { AskChoices, AudienceOption, Block, SourceCard } from "@/lib/answers/types"
import { approve, reject, useLiveActions } from "@/lib/demo/actions-client"
import { DONE_TEXT } from "@/lib/demo/actions"
import { addAudit, demoNow, setState, useStore } from "@/lib/demo/store"
import { addDays, fmtDay, fmtTime } from "@/lib/demo/time"
import { cn } from "@/lib/utils"

import { connectorById, isConnectorId } from "@/lib/demo/providers"

import { AppIcon, ConnectorLogo, TeamsMark } from "../common/logos"
import { LunoMark } from "../common/person"
import { useAppSession } from "../shell/session-context"
import { Citation, SourcePreview } from "./citation"

const enter = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.25, ease: [0.2, 0.7, 0.2, 1] as const },
}

export function AudienceBadge({
  label,
  surface,
}: {
  label: string
  surface: AudienceOption["surface"]
}) {
  const icon =
    surface === "web" ? (
      <LockIcon className="size-3" strokeWidth={2} />
    ) : surface === "teams" ? (
      <TeamsMark className="size-3" />
    ) : (
      <HashIcon className="size-3" strokeWidth={2.25} />
    )
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-rule px-2 py-0.5 font-mono text-[10px] text-ink-3">
      {icon}
      {surface === "web" ? label : label.replace(/^#/, "")}
    </span>
  )
}

/** "48 ms", "3.2 s". */
function duration(ms: number) {
  return ms < 1000 ? `${Math.max(1, Math.round(ms))} ms` : `${(ms / 1000).toFixed(1)} s`
}

/** The audience option an answer was written for, or undefined for “just you”. */
function optionFor(choices: AskChoices, audience: string) {
  return audience === "dm" ? undefined : choices.audiences.find((a) => a.id === audience)
}

export function LunoAnswer({
  message,
  conversationId,
  audience,
  choices,
  selected,
  onInspect,
  onFollowup,
  onReask,
  last,
}: {
  message: LunoMessage
  conversationId: string
  audience: string
  choices: AskChoices
  selected: boolean
  onInspect: () => void
  onFollowup: (q: string) => void
  onReask: (audience: string) => void
  last: boolean
}) {
  const [stepsOpen, setStepsOpen] = useState(false)
  const { base } = useAppSession()
  const answering = message.blocks.length > 0
  const done = message.status === "done"
  const streaming = message.status === "streaming"
  const thinking = message.status === "thinking"
  const surface = audience === "dm" ? "web" : (optionFor(choices, audience)?.surface ?? "slack")

  if (message.hidden) {
    return (
      <article className="flex gap-3 sm:gap-4">
        <LunoMark size="md" className="mt-0.5" />
        <p className="mt-1 flex items-start gap-2 rounded-md border border-rule bg-paper-sunken px-3 py-2 text-[13px] text-ink-2">
          <LockIcon className="mt-0.5 size-3.5 shrink-0 text-ink-3" strokeWidth={2} />
          This answer drew on something you can no longer open, so it isn’t shown. Ask again for an
          answer from what you can open now.
        </p>
      </article>
    )
  }

  return (
    <article
      aria-busy={!done}
      className={cn(
        "group/answer relative flex gap-3 sm:gap-4",
        selected &&
          "before:absolute before:top-0 before:-left-4 before:h-full before:w-0.5 before:rounded-full before:bg-signal/70 sm:before:-left-5",
      )}
    >
      <LunoMark size="md" className="mt-0.5" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-[13px] font-semibold">Luno</span>
          {message.meta ? (
            <AudienceBadge label={message.meta.audienceLabel} surface={surface} />
          ) : null}
          {message.meta?.preview ? (
            <span className="rounded-full bg-signal-soft px-2 py-0.5 font-mono text-[10px] text-signal">
              Preview as {message.meta.asker.name.split(" ")[0]}
            </span>
          ) : null}
          <span className="font-mono text-[11px] text-ink-3 tabular-nums">
            {fmtTime(message.at)}
          </span>
        </div>

        {/* Thinking steps: live while working, then folded into one line. */}
        <div className="mt-2">
          {answering ? (
            <button
              type="button"
              onClick={() => setStepsOpen((o) => !o)}
              aria-expanded={stepsOpen}
              className="inline-flex items-center gap-1.5 rounded-sm font-mono text-[11px] text-ink-3 transition-colors hover:text-ink"
            >
              <CheckIcon aria-hidden className="size-3 text-ok" strokeWidth={2.5} />
              {`Worked for ${duration(
                message.workedMs ?? message.steps.reduce((a, s) => a + s.step.ms, 0),
              )}${message.workedMs !== undefined && message.summary ? ` · ${message.summary}` : ""}`}
              <ChevronDownIcon
                aria-hidden
                className={cn("size-3 transition-transform", stepsOpen && "rotate-180")}
                strokeWidth={2}
              />
            </button>
          ) : null}
          <AnimatePresence initial={false}>
            {!answering || stepsOpen ? (
              <m.ol
                key="steps"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.25 }}
                className={cn("space-y-1.5 overflow-hidden", answering && "mt-2")}
              >
                {thinking && message.steps.length === 0 ? (
                  <li className="flex items-center gap-2 font-mono text-xs">
                    <span className="inline-flex size-3 items-center justify-center">
                      <span className="live-dot size-1.5 rounded-full bg-signal text-signal" />
                    </span>
                    <span className="shimmer-text">Reading the question</span>
                  </li>
                ) : null}
                {message.steps.map((s, i) =>
                  s ? (
                    <m.li
                      key={i}
                      initial={{ opacity: 0, x: -4 }}
                      animate={{ opacity: 1, x: 0 }}
                      className="flex min-w-0 items-start gap-2 font-mono text-xs leading-5"
                    >
                      <span className="mt-[3px] inline-flex size-3 shrink-0 items-center justify-center">
                        {s.status === "done" ? (
                          <CheckIcon aria-hidden className="size-3 text-ok" strokeWidth={2.5} />
                        ) : (
                          <span className="live-dot size-1.5 rounded-full bg-signal text-signal" />
                        )}
                      </span>
                      <span className="min-w-0">
                        <span
                          className={
                            s.status === "active" && message.status !== "stopped"
                              ? "shimmer-text"
                              : "text-ink-2"
                          }
                        >
                          {s.step.label}
                        </span>
                        {s.step.apps?.length ? (
                          <span className="ml-2 inline-flex translate-y-[2px] gap-1">
                            {s.step.apps.map((a) => (
                              <AppIcon key={a} app={a} className="size-3" />
                            ))}
                          </span>
                        ) : null}
                        {s.status === "done" ? (
                          <span className="text-ink-3"> — {s.step.done}</span>
                        ) : null}
                      </span>
                    </m.li>
                  ) : null,
                )}
              </m.ol>
            ) : null}
          </AnimatePresence>
        </div>

        {answering ? (
          <Blocks
            blocks={message.blocks}
            sources={message.sources}
            streaming={streaming}
            abstained={message.abstained}
          />
        ) : null}

        {message.status === "stopped" ? (
          <p className="mt-3 font-mono text-[11px] text-ink-3">
            Stopped. Nothing after this point was written.
          </p>
        ) : null}
        {message.status === "error" ? (
          <p
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-md border border-rule bg-paper-sunken px-3 py-2 text-[13px] text-ink-2"
          >
            <TriangleAlertIcon className="size-4 text-signal" strokeWidth={1.75} />
            {message.error}
          </p>
        ) : null}

        {done && message.verified ? (
          <p className="mt-3 inline-flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-md border border-ok/30 bg-paper-raised px-2.5 py-1.5 text-xs text-ink-2">
            <BadgeCheckIcon className="size-3.5 text-ok" strokeWidth={2} />
            <span className="font-medium text-ok">Verified answer</span>· {message.verified.owner} ·{" "}
            {fmtDay(message.verified.verified)} · re-check due {fmtDay(message.verified.expires)}
          </p>
        ) : null}

        {done && message.note && !message.missing?.length ? (
          <p className="mt-3 font-mono text-[11px] leading-relaxed text-ink-3">{message.note}</p>
        ) : null}

        {done ? (
          <NextSteps
            message={message}
            audience={audience}
            base={base}
            onPrivate={() => onReask("dm")}
          />
        ) : null}

        {message.sources.length && answering ? (
          <m.ol {...enter} className="mt-4 flex flex-wrap gap-1.5" aria-label="Sources">
            {message.sources.map((s) => (
              <li key={s.id}>
                <SourceChip source={s} />
              </li>
            ))}
          </m.ol>
        ) : null}

        {done && message.abstained ? (
          <p className="mt-3 flex items-center gap-1.5 font-mono text-[11px] text-ink-3">
            <LockIcon aria-hidden className="size-3" strokeWidth={2} />
            Nothing outside{" "}
            {message.meta?.preview ? `${message.meta.asker.name.split(" ")[0]}’s` : "your"} access
            was used or mentioned
          </p>
        ) : null}

        <AnimatePresence>
          {message.action ? (
            <m.div
              key="action"
              initial={{ opacity: 0, y: 10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ type: "spring", stiffness: 380, damping: 30 }}
            >
              <ActionCard message={message} preview={message.meta?.preview ?? false} />
            </m.div>
          ) : null}
        </AnimatePresence>

        {done ? (
          <Footer
            message={message}
            conversationId={conversationId}
            audience={audience}
            choices={choices}
            onInspect={onInspect}
            onReask={onReask}
          />
        ) : null}

        {done && last && message.followups.length ? (
          <m.ul {...enter} className="mt-5 space-y-1.5">
            {message.followups.map((q) => (
              <li key={q}>
                <button
                  type="button"
                  onClick={() => onFollowup(q)}
                  className="inline-flex items-center gap-2 rounded-md px-1 py-1 text-left text-[13px] text-ink-2 transition-colors hover:text-ink"
                >
                  <CornerDownRightIcon
                    className="size-3.5 shrink-0 text-ink-3"
                    strokeWidth={1.75}
                  />
                  {q}
                </button>
              </li>
            ))}
          </m.ul>
        ) : null}
      </div>
    </article>
  )
}

/**
 * When an answer is thin or empty, say why and offer the way forward: connect the
 * tools the question usually needs, or ask privately when a channel is the limit.
 */
function NextSteps({
  message,
  audience,
  base,
  onPrivate,
}: {
  message: LunoMessage
  audience: string
  base: string
  onPrivate: () => void
}) {
  const missing = (message.missing ?? []).filter(isConnectorId)
  const channel = audience !== "dm" && message.abstained && !message.meta?.preview
  if (!missing.length && !channel) return null
  const label = (message.meta?.audienceLabel ?? "").split(" · ")[0]
  const members = message.meta?.readers.length ?? 0
  return (
    <div className="mt-4 rounded-lg border border-rule bg-paper-raised p-3.5">
      {missing.length ? (
        <>
          <p className="text-[13px] font-medium text-ink">
            {message.abstained
              ? "This usually lives in tools that aren’t connected yet"
              : "This answer only uses the tools that are connected"}
          </p>
          <p className="mt-0.5 text-xs text-ink-3">{message.note}</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {missing.slice(0, 3).map((id) => (
              <Link
                key={id}
                href={`${base}/connections?connect=${id}`}
                className="inline-flex h-8 items-center gap-2 rounded-md border border-rule-strong bg-paper px-2.5 text-xs font-medium text-ink transition-colors hover:border-ink-3"
              >
                <ConnectorLogo id={id} className="size-3.5" />
                Connect {connectorById[id].name}
              </Link>
            ))}
          </div>
        </>
      ) : null}
      {channel ? (
        <div
          className={cn(
            "flex flex-wrap items-center gap-x-3 gap-y-2",
            missing.length && "mt-3 border-t border-rule pt-3",
          )}
        >
          <p className="min-w-0 flex-1 text-xs text-ink-3">
            Answers in {label} only use what all {members} people there can open.
          </p>
          <button
            type="button"
            onClick={onPrivate}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-ink px-2.5 text-xs font-medium text-paper hover:opacity-90"
          >
            <LockIcon className="size-3" strokeWidth={2} />
            Ask just me instead
          </button>
        </div>
      ) : null}
    </div>
  )
}

export function blocksToText(blocks: Block[]) {
  return blocks
    .map(
      (b) =>
        (b.kind === "li" ? "• " : "") +
        b.runs.map((r) => ("t" in r ? r.t : "strong" in r ? r.strong : `[${r.cite}]`)).join(""),
    )
    .join("\n")
}

function Blocks({
  blocks,
  sources,
  streaming,
  abstained,
}: {
  blocks: Block[]
  sources: SourceCard[]
  streaming: boolean
  abstained?: boolean
}) {
  const byN = new Map(sources.map((s) => [s.n, s]))
  const out: ReactNode[] = []
  let list: ReactNode[] = []
  const flush = () => {
    if (list.length) {
      out.push(
        <ul key={`ul-${out.length}`} className="space-y-2">
          {list}
        </ul>,
      )
      list = []
    }
  }
  blocks.forEach((block, bi) => {
    const isLast = bi === blocks.length - 1
    const content = (
      <>
        {block.runs.map((r, ri) =>
          "t" in r ? (
            <span key={ri}>{r.t}</span>
          ) : "strong" in r ? (
            <strong key={ri} className="font-semibold text-ink">
              {r.strong}
            </strong>
          ) : (
            <Citation key={ri} n={r.cite} source={byN.get(r.cite)} />
          ),
        )}
        {streaming && isLast ? (
          <span
            aria-hidden
            className="ml-0.5 inline-block h-[1.05em] w-[2px] translate-y-[0.2em] animate-pulse bg-signal"
          />
        ) : null}
      </>
    )
    if (block.kind === "li") {
      list.push(
        <li key={bi} className="relative pl-4">
          <span
            aria-hidden
            className="absolute top-[0.62em] left-0.5 size-1 rounded-full bg-ink-3"
          />
          {content}
        </li>,
      )
    } else {
      flush()
      out.push(<p key={bi}>{content}</p>)
    }
  })
  flush()
  return (
    <div
      className={cn(
        "mt-3 space-y-3 text-[15px] leading-[1.65] text-ink",
        abstained && "border-l-2 border-rule-strong pl-3 text-ink-2",
      )}
    >
      {out}
    </div>
  )
}

function SourceChip({ source }: { source: SourceCard }) {
  return (
    <HoverCard openDelay={120} closeDelay={80}>
      <HoverCardTrigger asChild>
        <a
          href={source.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-7 max-w-[280px] items-center gap-1.5 rounded-md border border-rule bg-paper-raised pr-2 pl-1.5 text-xs text-ink-2 transition-colors hover:border-rule-strong hover:text-ink"
        >
          <span className="font-mono text-[10px] text-signal tabular-nums">{source.n}</span>
          <AppIcon app={source.app} className="size-3" />
          <span className="truncate">{source.title}</span>
          <span className="shrink-0 font-mono text-[10px] text-ink-3">{fmtDay(source.date)}</span>
        </a>
      </HoverCardTrigger>
      <HoverCardContent
        side="top"
        align="start"
        className="w-[340px] overflow-hidden border-rule bg-paper-raised p-0 text-ink"
      >
        <SourcePreview source={source} />
      </HoverCardContent>
    </HoverCard>
  )
}

function ActionCard({ message, preview }: { message: LunoMessage; preview: boolean }) {
  const action = message.action!
  const live = useLiveActions().find((a) => a.id === action.id)
  const status = live?.status ?? "proposed"
  const [editing, setEditing] = useState(false)
  const [body, setBody] = useState(action.preview.body)
  const executing = status === "executing" || status === "approved"
  const settled =
    status === "succeeded" || status === "rejected" || status === "expired" || status === "blocked"
  const reason =
    action.verdict === "automatic" ? "A workspace rule runs this automatically." : action.reasons[0]

  return (
    <div className="mt-5 overflow-hidden rounded-lg border border-rule bg-paper-raised shadow-[0_1px_2px_rgb(21_20_18/0.05)]">
      <div className="flex items-center justify-between gap-3 border-b border-rule px-3.5 py-2">
        <span className="flex min-w-0 items-center gap-2 text-[13px]">
          <AppIcon app={action.app} className="size-3.5" />
          <span className="truncate font-medium">{action.title}</span>
          <span className="hidden truncate text-ink-3 sm:inline">· {action.target}</span>
        </span>
        <span
          className={cn(
            "shrink-0 font-mono text-[10px] tracking-[0.06em] uppercase",
            status === "succeeded"
              ? "text-ok"
              : status === "proposed"
                ? "text-signal"
                : "text-ink-3",
          )}
        >
          {preview
            ? "Preview only"
            : status === "succeeded"
              ? "Done"
              : status === "rejected"
                ? "Dismissed"
                : executing
                  ? "Running"
                  : "Needs your approval"}
        </span>
      </div>
      <div className="px-3.5 py-3">
        {action.preview.to ? (
          <p className="mb-1.5 font-mono text-[11px] text-ink-3">To: {action.preview.to}</p>
        ) : null}
        {action.preview.channel ? (
          <p className="mb-1.5 font-mono text-[11px] text-ink-3">In: {action.preview.channel}</p>
        ) : null}
        {editing ? (
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={4}
            className="w-full resize-none rounded-md border border-rule-strong bg-paper px-3 py-2 text-[13px] leading-relaxed outline-none focus-visible:border-ink"
          />
        ) : (
          <p className="border-l-2 border-rule-strong pl-3 text-[13px] leading-relaxed text-ink-2">
            {body}
          </p>
        )}
        <p className="mt-2.5 font-mono text-[11px] text-ink-3">{reason}</p>
      </div>
      <div className="flex min-h-12 flex-wrap items-center gap-2 border-t border-rule bg-paper px-3.5 py-2">
        {preview ? (
          <p className="text-[13px] text-ink-3">
            Nothing is proposed while you preview someone else’s view.
          </p>
        ) : settled ? (
          <p
            className={cn(
              "flex items-center gap-1.5 text-[13px]",
              status === "succeeded" ? "text-ok" : "text-ink-3",
            )}
          >
            {status === "succeeded" ? (
              <>
                <CheckIcon className="size-3.5" strokeWidth={2.5} />
                {DONE_TEXT[action.kind]} · run once with key {action.key} · in the audit log
              </>
            ) : (
              "Dismissed. Nothing ran."
            )}
          </p>
        ) : (
          <>
            <button
              type="button"
              disabled={executing}
              onClick={() => {
                setEditing(false)
                approve(action.id)
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-ink px-3 text-[13px] font-medium text-paper transition-[transform,opacity] hover:opacity-90 active:scale-[0.97] disabled:opacity-70"
            >
              {executing ? (
                <>
                  <span
                    aria-hidden
                    className="size-3 animate-spin rounded-full border-[1.5px] border-paper/40 border-t-paper"
                  />
                  Running…
                </>
              ) : (
                action.approve
              )}
            </button>
            <button
              type="button"
              disabled={executing}
              onClick={() => setEditing((e) => !e)}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-rule-strong px-3 text-[13px] text-ink-2 hover:text-ink"
            >
              <PencilIcon className="size-3" strokeWidth={2} />
              {editing ? "Done editing" : "Edit"}
            </button>
            <button
              type="button"
              disabled={executing}
              onClick={() => reject(action.id)}
              className="inline-flex h-8 items-center rounded-md px-3 text-[13px] text-ink-3 hover:bg-paper-sunken hover:text-ink"
            >
              Not now
            </button>
          </>
        )}
      </div>
    </div>
  )
}

function Footer({
  message,
  conversationId,
  audience,
  choices,
  onInspect,
  onReask,
}: {
  message: LunoMessage
  conversationId: string
  audience: string
  choices: AskChoices
  onInspect: () => void
  onReask: (audience: string) => void
}) {
  const { workspace } = useAppSession()
  const verified = useStore((s) => s.verified)
  const isVerified = verified.some((v) => v.id === `v-${message.id}`)
  const [copied, setCopied] = useState(false)
  const targets = choices.audiences.filter((a) => a.kind === "channel" && a.id !== audience)

  const rate = (feedback: "up" | "down") => {
    if (message.feedback === feedback) return
    updateMessage(conversationId, message.id, (m) => ({ ...m, feedback }))
    if (message.answerId) {
      void rateAnswer({ slug: workspace.slug, answerId: message.answerId, rating: feedback })
    }
    toast(feedback === "up" ? "Thanks — marked helpful" : "Thanks — marked not helpful")
  }

  const asText = () =>
    `${blocksToText(message.blocks)}\n\n${message.sources.map((s) => `[${s.n}] ${s.title} — ${s.url}`).join("\n")}`

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(asText())
    } catch {
      // Clipboard can be blocked; the button still confirms.
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  const verify = () => {
    const answer = blocksToText(message.blocks).replace(/\[\d+\]/g, "")
    setState((s) => ({
      ...s,
      verified: [
        {
          id: `v-${message.id}`,
          question: message.question,
          answer,
          sources: message.sources.map((x) => x.id),
          owner: "tom",
          verified: demoNow().slice(0, 10),
          expires: addDays(demoNow().slice(0, 10), 90),
        },
        ...s.verified,
      ],
    }))
    addAudit({
      actor: "tom",
      verb: "verified",
      object: `answer “${message.question}”`,
      category: "knowledge",
      detail: "Re-check due in 90 days",
    })
    toast.success("Verified", {
      description: `You own it. The next person who asks gets it instantly, until ${fmtDay(addDays(demoNow().slice(0, 10), 90))}.`,
    })
  }

  const share = async (target: AudienceOption) => {
    if (!message.answerId) return
    const check = await checkShare({
      slug: workspace.slug,
      answerId: message.answerId,
      audience: target.id,
    })
    if ("error" in check) {
      toast.error(check.error)
      return
    }
    const label = target.label
    if (check.ok) {
      try {
        await navigator.clipboard.writeText(asText())
      } catch {
        // Clipboard can be blocked; the check still stands.
      }
      toast.success(`Safe to share in ${label}`, {
        description: `Every source is open to all ${check.readers} people there. The answer and its sources are copied — paste them there.`,
      })
    } else {
      toast(`Not everyone in ${label} can open this`, {
        description: `${check.blocked} of the sources aren’t open to everyone there. Ask in ${label} to get an answer they can all see.`,
        action: { label: `Ask in ${label}`, onClick: () => onReask(target.id) },
      })
    }
  }

  const iconButton =
    "inline-flex size-8 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-paper-sunken hover:text-ink [&_svg]:size-3.5"

  return (
    <div className="mt-4 flex flex-wrap items-center gap-0.5 opacity-100 transition-opacity sm:opacity-70 sm:group-hover/answer:opacity-100">
      <button
        type="button"
        aria-label="Helpful"
        aria-pressed={message.feedback === "up"}
        onClick={() => rate("up")}
        className={cn(iconButton, message.feedback === "up" && "text-ok")}
      >
        <ThumbsUpIcon strokeWidth={1.75} />
      </button>
      <button
        type="button"
        aria-label="Not helpful"
        aria-pressed={message.feedback === "down"}
        onClick={() => rate("down")}
        className={cn(iconButton, message.feedback === "down" && "text-signal")}
      >
        <ThumbsDownIcon strokeWidth={1.75} />
      </button>
      <button
        type="button"
        aria-label="Copy answer with sources"
        onClick={copy}
        className={iconButton}
      >
        {copied ? (
          <CheckIcon className="text-ok" strokeWidth={2.5} />
        ) : (
          <CopyIcon strokeWidth={1.75} />
        )}
      </button>
      <span aria-hidden className="mx-1 h-4 w-px bg-rule" />
      {!message.abstained && !message.meta?.preview ? (
        <button
          type="button"
          disabled={isVerified || Boolean(message.verified)}
          onClick={verify}
          className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs text-ink-2 transition-colors hover:bg-paper-sunken hover:text-ink disabled:text-ok disabled:hover:bg-transparent"
        >
          <BadgeCheckIcon className="size-3.5" strokeWidth={1.75} />
          {isVerified || message.verified ? "Verified" : "Verify"}
        </button>
      ) : null}
      {!message.abstained && !message.meta?.preview && targets.length && message.answerId ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs text-ink-2 transition-colors hover:bg-paper-sunken hover:text-ink"
            >
              <Share2Icon className="size-3.5" strokeWidth={1.75} />
              Share
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-64">
            <DropdownMenuLabel className="text-xs font-normal text-ink-3">
              Luno checks every source is open to everyone there first.
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {targets.map((a) => (
              <DropdownMenuItem
                key={a.id}
                onSelect={() => void share(a)}
                className="gap-2 text-[13px]"
              >
                {a.surface === "teams" ? (
                  <TeamsMark className="size-3.5" />
                ) : (
                  <HashIcon className="size-3.5 text-ink-3" strokeWidth={2.25} />
                )}
                <span className="flex-1 truncate">{a.label.replace(/^#/, "")}</span>
                <span className="font-mono text-[10px] text-ink-3">{a.members}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      <button
        type="button"
        onClick={onInspect}
        className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs text-ink-2 transition-colors hover:bg-paper-sunken hover:text-ink"
      >
        <PanelRightIcon className="size-3.5" strokeWidth={1.75} />
        Why this answer
      </button>
    </div>
  )
}
