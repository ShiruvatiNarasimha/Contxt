// Conversations on screen: the ones loaded from the API and the ones streaming now.
// In memory only — conversations are private and live on the server, so nothing is
// left behind in the browser’s storage.
import { useSyncExternalStore } from "react"

import type {
  AccessView,
  ActionView,
  AnswerEvent,
  AnswerMeta,
  Block,
  SourceCard,
  StageView,
  StepView,
  VerifiedView,
} from "./types"

export type UserMessage = { id: string; role: "user"; text: string; at: string }

export type LunoMessage = {
  id: string
  role: "luno"
  at: string
  question: string
  status: "thinking" | "streaming" | "done" | "stopped" | "error"
  /** The answer’s id on the server, once known. */
  answerId?: string
  meta?: AnswerMeta
  steps: { step: StepView; status: "active" | "done" }[]
  stages: ({ stage: StageView; status: "active" | "done" } | null)[]
  blocks: Block[]
  sources: SourceCard[]
  action?: ActionView
  followups: string[]
  abstained?: boolean
  workedMs?: number
  summary?: string
  access?: AccessView
  verified?: VerifiedView
  note?: string | null
  missing?: string[] | null
  error?: string
  feedback?: "up" | "down"
  /** It drew on something you can no longer open, so it isn’t shown. */
  hidden?: boolean
}

export type ChatMessage = UserMessage | LunoMessage

export type Conversation = {
  id: string
  title: string
  createdAt: string
  /** "dm" or "channel:<id>" for the next question. */
  audience: string
  /** Identity an admin previews as, for the next question. */
  viewAs: string | null
  messages: ChatMessage[]
}

type State = { conversations: Record<string, Conversation> }

let state: State = { conversations: {} }
const listeners = new Set<() => void>()
const EMPTY: State = { conversations: {} }

function emit() {
  for (const l of listeners) l()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useConversation(id: string | null | undefined) {
  return useSyncExternalStore(
    subscribe,
    () => (id ? state.conversations[id] : undefined) ?? null,
    () => (id ? EMPTY.conversations[id] : undefined) ?? null,
  )
}

/** Conversations started on this page that the server list may not have yet. */
export function useLiveConversations() {
  return useSyncExternalStore(
    subscribe,
    () => state.conversations,
    () => EMPTY.conversations,
  )
}

export function getConversation(id: string) {
  return state.conversations[id] ?? null
}

export function putConversation(conversation: Conversation) {
  state = { conversations: { ...state.conversations, [conversation.id]: conversation } }
  emit()
}

export function updateConversation(id: string, update: (c: Conversation) => Conversation) {
  const current = state.conversations[id]
  if (!current) return
  putConversation(update(current))
}

export function updateMessage(
  conversationId: string,
  messageId: string,
  update: (m: LunoMessage) => LunoMessage,
) {
  updateConversation(conversationId, (c) => ({
    ...c,
    messages: c.messages.map((m) => (m.id === messageId && m.role === "luno" ? update(m) : m)),
  }))
}

/** A new conversation gets its server id when its first answer starts. */
export function rekeyConversation(from: string, to: string) {
  const current = state.conversations[from]
  if (!current || from === to) return
  const conversations = { ...state.conversations }
  delete conversations[from]
  conversations[to] = { ...current, id: to }
  state = { conversations }
  emit()
}

export function forgetConversation(id: string) {
  if (!state.conversations[id]) return
  const conversations = { ...state.conversations }
  delete conversations[id]
  state = { conversations }
  emit()
}

export function uid(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`
}

/** Apply one streamed event to the answer it belongs to. */
export function apply(m: LunoMessage, e: AnswerEvent): LunoMessage {
  switch (e.type) {
    case "meta":
      return {
        ...m,
        answerId: e.answerId,
        meta: {
          title: e.title,
          audience: e.audience,
          audienceLabel: e.audienceLabel,
          asker: e.asker,
          readers: e.readers,
          preview: e.preview,
          conversationId: e.conversationId,
          answerId: e.answerId,
        },
      }
    case "step": {
      const steps = [...m.steps]
      steps[e.index] = { step: e.step, status: e.status }
      return { ...m, steps }
    }
    case "stage": {
      const stages = [...m.stages]
      stages[e.index] = { stage: e.stage, status: e.status }
      return { ...m, stages }
    }
    case "sources":
      return { ...m, sources: e.sources }
    case "block":
      return { ...m, status: "streaming", blocks: [...m.blocks, { kind: e.kind, runs: [] }] }
    case "delta": {
      const blocks = [...m.blocks]
      const last = blocks.at(-1)
      if (!last) return m
      const runs = [...last.runs]
      for (const run of e.runs) {
        const prev = runs.at(-1)
        // Merge consecutive text of the same kind, so rendering stays cheap.
        if (prev && "t" in prev && "t" in run) runs[runs.length - 1] = { t: prev.t + run.t }
        else if (prev && "strong" in prev && "strong" in run)
          runs[runs.length - 1] = { strong: prev.strong + run.strong }
        else runs.push(run)
      }
      blocks[blocks.length - 1] = { ...last, runs }
      return { ...m, blocks }
    }
    case "action":
      return { ...m, action: e.action }
    case "followups":
      return { ...m, followups: e.items }
    case "done":
      return {
        ...m,
        status: "done",
        abstained: e.abstained,
        workedMs: e.workedMs,
        summary: e.summary,
        access: e.access,
        verified: e.verified,
        note: e.note,
        missing: e.missing,
      }
    case "error":
      return { ...m, status: "error", error: e.message }
  }
}
