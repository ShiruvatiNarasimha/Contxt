// A stored conversation (GET /conversations/{id}) → what the Ask screen renders.
import type { Schemas } from "@/lib/api/types"
import { wallClock } from "@/lib/format"

import type { Conversation, LunoMessage, UserMessage } from "./store"
import type { AnswerMeta, SourceCard, StageView, StepView } from "./types"

type ApiConversation = Schemas["ConversationOut"]
type ApiTurn = Schemas["TurnOut"]

function answerFrom(turn: ApiTurn, at: string): LunoMessage {
  const view = turn.view
  const base: LunoMessage = {
    id: `a_${turn.id}`,
    role: "luno",
    at,
    question: turn.question,
    answerId: turn.id,
    status: turn.status === "streaming" ? "stopped" : turn.status,
    steps: [],
    stages: [null, null, null, null, null, null],
    blocks: [],
    sources: [],
    followups: [],
    feedback: turn.feedback ?? undefined,
    hidden: turn.hidden,
  }
  if (!view) return base
  const done = view.done
  return {
    ...base,
    meta: (view.meta as AnswerMeta | null | undefined) ?? undefined,
    steps: (view.steps ?? []).map((s) => ({ step: s.step as StepView, status: s.status })),
    stages: Array.from({ length: 6 }, (_, i) => {
      const s = view.stages?.[i]
      return s ? { stage: s.stage as StageView, status: s.status } : null
    }),
    blocks: (view.blocks ?? []) as LunoMessage["blocks"],
    sources: (view.sources ?? []) as SourceCard[],
    followups: view.followups ?? [],
    abstained: done?.abstained,
    workedMs: done?.workedMs,
    summary: done?.summary,
    access: done?.access as LunoMessage["access"],
    note: done?.note,
    missing: done?.missing,
    error: view.error ?? (turn.status === "error" ? "Luno couldn’t answer this one." : undefined),
  }
}

export function conversationFrom(
  c: ApiConversation,
  timeZone: string | null,
  fallbackAudience = "dm",
): Conversation {
  const messages: Conversation["messages"] = []
  let audience = fallbackAudience
  let viewAs: string | null = null
  for (const turn of c.turns) {
    const at = wallClock(turn.created_at, timeZone)
    const user: UserMessage = { id: `q_${turn.id}`, role: "user", text: turn.question, at }
    const answer = answerFrom(turn, at)
    messages.push(user, answer)
    if (answer.meta) {
      audience = answer.meta.audience
      viewAs = answer.meta.preview ? answer.meta.asker.id : null
    }
  }
  return {
    id: c.id,
    title: c.title,
    createdAt: wallClock(c.created_at, timeZone),
    audience,
    viewAs,
    messages,
  }
}
