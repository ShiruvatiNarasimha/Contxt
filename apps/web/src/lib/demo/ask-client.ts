// Starts, streams and stops answers. The stream lives outside React components, so
// navigating between pages (or opening the conversation’s own URL) never cuts it off.
import type { AudienceId } from "./access"
import { registerProposal } from "./actions-client"
import { createParser } from "./engine/sse"
import type { AnswerEvent } from "./engine/types"
import type { PersonId } from "./people"
import {
  demoNow,
  getState,
  setState,
  uid,
  updateConversation,
  updateMessage,
  type Conversation,
  type MuseMessage,
} from "./store"

const controllers = new Map<string, AbortController>()

export type AskOptions = {
  conversationId?: string
  question: string
  audience: AudienceId
  viewAs: PersonId | null
  /** Replay without pacing, e.g. to rebuild an answer from history. */
  instant?: boolean
}

function emptyMessage(question: string): MuseMessage {
  return {
    id: uid("msg"),
    role: "muse",
    at: demoNow(),
    question,
    status: "thinking",
    steps: [],
    stages: [null, null, null, null, null, null],
    blocks: [],
    sources: [],
    followups: [],
  }
}

function apply(m: MuseMessage, e: AnswerEvent): MuseMessage {
  switch (e.type) {
    case "meta":
      return {
        ...m,
        meta: {
          title: e.title,
          audienceLabel: e.audienceLabel,
          asker: e.asker,
          readers: e.readers,
          preview: e.preview,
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

/** Ask a question; returns the conversation id (new or existing). */
export function ask(options: AskOptions): { conversationId: string; messageId: string } {
  const { question, audience, viewAs } = options
  let conversationId = options.conversationId
  const message = emptyMessage(question)
  const user = { id: uid("msg"), role: "user" as const, text: question, at: message.at }

  if (!conversationId || !getState().conversations.some((c) => c.id === conversationId)) {
    conversationId = conversationId ?? uid("c")
    const conversation: Conversation = {
      id: conversationId,
      title: question.length > 60 ? `${question.slice(0, 58)}…` : question,
      createdAt: message.at,
      audience,
      viewAs,
      messages: [user, message],
    }
    setState((s) => ({ ...s, conversations: [conversation, ...s.conversations].slice(0, 40) }))
  } else {
    updateConversation(conversationId, (c) => ({
      ...c,
      audience,
      viewAs,
      messages: [...c.messages, user, message],
    }))
  }

  void stream(conversationId, message.id, options)
  return { conversationId, messageId: message.id }
}

async function stream(conversationId: string, messageId: string, options: AskOptions) {
  const controller = new AbortController()
  controllers.set(messageId, controller)
  const verified = getState().verified
  let firstMeta = true
  let sourceIds: string[] = []

  const onEvent = (e: AnswerEvent) => {
    updateMessage(conversationId, messageId, (m) => apply(m, e))
    if (e.type === "sources") sourceIds = e.sources.map((s) => s.id)
    // Previews show what someone else would get; they never create real proposals.
    if (e.type === "action" && !options.viewAs && !options.instant) {
      registerProposal(e.action, `Your question “${options.question}”`, sourceIds)
    }
    if (e.type === "meta" && firstMeta) {
      firstMeta = false
      updateConversation(conversationId, (c) =>
        c.messages.filter((m) => m.role === "user").length === 1 ? { ...c, title: e.title } : c,
      )
    }
  }

  try {
    const response = await fetch("/api/ask", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        question: options.question,
        audience: options.audience,
        viewAs: options.viewAs,
        instant: options.instant ?? false,
        verified,
      }),
      signal: controller.signal,
    })
    if (!response.ok || !response.body) {
      const detail = await response.json().catch(() => null)
      throw new Error(
        (detail as { detail?: string } | null)?.detail ?? "Muse couldn’t answer just now.",
      )
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    const feed = createParser(onEvent)
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      feed(decoder.decode(value, { stream: true }))
    }
  } catch (error) {
    if (controller.signal.aborted) {
      updateMessage(conversationId, messageId, (m) =>
        m.status === "done" ? m : { ...m, status: "stopped" },
      )
    } else {
      updateMessage(conversationId, messageId, (m) => ({
        ...m,
        status: "error",
        error: error instanceof Error ? error.message : "Something went wrong.",
      }))
    }
  } finally {
    controllers.delete(messageId)
  }
}

export function stop(messageId: string) {
  controllers.get(messageId)?.abort()
}

export function isStreaming(messageId: string) {
  return controllers.has(messageId)
}
