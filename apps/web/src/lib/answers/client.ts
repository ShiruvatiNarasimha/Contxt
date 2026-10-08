// Starts, streams and stops answers. The stream lives outside React components, so
// moving between pages (or to the conversation’s own URL) never cuts it off.
import { wallClock } from "@/lib/format"

import { createParser } from "./sse"
import {
  apply,
  getConversation,
  putConversation,
  rekeyConversation,
  uid,
  updateConversation,
  updateMessage,
  type LunoMessage,
} from "./store"
import type { AnswerEvent } from "./types"

const controllers = new Map<string, AbortController>()

export type AskOptions = {
  slug: string
  timeZone: string | null
  /** The conversation to continue (its server id), if any. */
  conversationId?: string
  question: string
  audience: string
  viewAs: string | null
  /** Called once a new conversation has its server id. */
  onConversation?: (id: string) => void
}

function emptyAnswer(question: string, at: string): LunoMessage {
  return {
    id: uid("msg"),
    role: "luno",
    at,
    question,
    status: "thinking",
    steps: [],
    stages: [null, null, null, null, null, null],
    blocks: [],
    sources: [],
    followups: [],
  }
}

/** Ask a question. Returns the key the conversation is stored under right now. */
export function ask(options: AskOptions): { conversationId: string; messageId: string } {
  const { question, audience, viewAs } = options
  const at = wallClock(new Date().toISOString(), options.timeZone)
  const message = emptyAnswer(question, at)
  const user = { id: uid("msg"), role: "user" as const, text: question, at }
  const existing = options.conversationId ? getConversation(options.conversationId) : null
  const key = existing?.id ?? options.conversationId ?? uid("new")

  if (existing) {
    updateConversation(key, (c) => ({
      ...c,
      audience,
      viewAs,
      messages: [...c.messages, user, message],
    }))
  } else {
    putConversation({
      id: key,
      title: question.length > 60 ? `${question.slice(0, 58)}…` : question,
      createdAt: at,
      audience,
      viewAs,
      messages: [user, message],
    })
  }
  void stream(key, message.id, options)
  return { conversationId: key, messageId: message.id }
}

async function stream(key: string, messageId: string, options: AskOptions) {
  const controller = new AbortController()
  controllers.set(messageId, controller)
  let conversationKey = key

  const onEvent = (e: AnswerEvent) => {
    if (e.type === "meta" && e.conversationId !== conversationKey) {
      // A new conversation: from now on it goes by its server id.
      rekeyConversation(conversationKey, e.conversationId)
      conversationKey = e.conversationId
      updateConversation(conversationKey, (c) => ({ ...c, title: e.title }))
      options.onConversation?.(e.conversationId)
    }
    updateMessage(conversationKey, messageId, (m) => apply(m, e))
  }

  try {
    const response = await fetch("/api/ask", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        workspace: options.slug,
        question: options.question,
        conversationId: options.conversationId ?? null,
        audience: options.audience,
        previewAs: options.viewAs,
      }),
      signal: controller.signal,
    })
    if (!response.ok || !response.body) {
      const detail = await response.json().catch(() => null)
      throw new Error(
        (detail as { detail?: string } | null)?.detail ?? "Luno couldn’t answer just now.",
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
    // A stream that ends without `done` or `error` was cut off.
    updateMessage(conversationKey, messageId, (m) =>
      m.status === "done" || m.status === "error"
        ? m
        : { ...m, status: "error", error: "The answer was cut off. Try again." },
    )
  } catch (error) {
    if (controller.signal.aborted) {
      updateMessage(conversationKey, messageId, (m) =>
        m.status === "done" ? m : { ...m, status: "stopped" },
      )
    } else {
      updateMessage(conversationKey, messageId, (m) => ({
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
