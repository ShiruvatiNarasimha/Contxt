// What the person does during the demo — conversations, approvals, verified answers,
// resolved conflicts, settings — kept in the browser (localStorage) so it survives
// reloads without a backend. The real product keeps all of this in the API; the
// hooks below are the seam where Server Actions will go.
//
// Components read it with useStore(selector). Selectors must return existing
// references (slices of state), never new objects, or React re-renders forever.
import { useSyncExternalStore } from "react"

import type { AudienceId } from "./access"
import type { ActionKind, ActionStatus, PolicyMode } from "./actions"
import type { AuditEvent } from "./audit"
import type { DeliveryChannel, NudgeKind } from "./briefs"
import type {
  AccessView,
  ActionView,
  Block,
  ReaderView,
  SourceCard,
  StageView,
  StepView,
  VerifiedView,
} from "./engine/types"
import type { PersonId, WorkspaceRole } from "./people"
import type { ConnectorId } from "./providers"
import { DEMO_NOW, minuteNumber } from "./time"

export type UserMessage = { id: string; role: "user"; text: string; at: string }

export type LunoMessage = {
  id: string
  role: "luno"
  at: string
  question: string
  status: "thinking" | "streaming" | "done" | "stopped" | "error"
  meta?: {
    title: string
    audienceLabel: string
    asker: ReaderView
    readers: ReaderView[]
    preview: boolean
  }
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
  note?: string
  missing?: ConnectorId[]
  error?: string
  feedback?: "up" | "down"
}

export type ChatMessage = UserMessage | LunoMessage

export type Conversation = {
  id: string
  title: string
  createdAt: string
  audience: AudienceId
  viewAs: PersonId | null
  messages: ChatMessage[]
}

export type ActionState = { status: ActionStatus; at: string; by: "you" | "rule"; result?: string }

export type SessionProposal = ActionView & { created: string; via: string; sources: string[] }

export type SessionVerified = {
  id: string
  question: string
  answer: string
  sources: string[]
  owner: PersonId
  verified: string
  expires: string
}

export type BriefPrefs = {
  limit: number
  quietHours: boolean
  quietFrom: string
  quietTo: string
  digest: string
  channel: DeliveryChannel
  kinds: Partial<Record<NudgeKind, boolean>>
}

export type StoreState = {
  v: 2
  /** Real ms when this demo session started; the demo clock runs from 09:12 then. */
  startedAt: number
  conversations: Conversation[]
  actions: Record<string, ActionState>
  sessionActions: Record<string, SessionProposal>
  policies: Partial<Record<ActionKind, PolicyMode>>
  conflicts: Record<string, { state: "asked" | "resolved" | "dismissed"; at: string }>
  verified: SessionVerified[]
  /** Verified answers re-checked this session: id → date. */
  renewed: Record<string, string>
  nudges: Record<string, "useful" | "dismiss" | "less">
  brief: BriefPrefs
  invites: { email: string; role: WorkspaceRole; at: string }[]
  apiKeys: { id: string; name: string; prefix: string; created: string }[]
  exclusions: { id: string; kind: string; label: string; at: string }[]
  removedExclusions: string[]
  audit: AuditEvent[]
  read: string[]
  theme: "light" | "dark"
}

const KEY = "luno:demo:v2"

const initial: StoreState = {
  v: 2,
  startedAt: 0,
  conversations: [],
  actions: {},
  sessionActions: {},
  policies: {},
  conflicts: {},
  verified: [],
  renewed: {},
  nudges: {},
  brief: {
    limit: 3,
    quietHours: true,
    quietFrom: "20:00",
    quietTo: "08:00",
    digest: "08:30",
    channel: "slack",
    kinds: {},
  },
  invites: [],
  apiKeys: [],
  exclusions: [],
  removedExclusions: [],
  audit: [],
  read: [],
  theme: "light",
}

function load(): StoreState {
  if (typeof window === "undefined") return initial
  try {
    const raw = window.localStorage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as StoreState
      if (parsed.v === 2)
        return { ...initial, ...parsed, brief: { ...initial.brief, ...parsed.brief } }
    }
  } catch {
    // Private mode or a corrupt entry: start fresh.
  }
  return { ...initial, startedAt: Date.now() }
}

let state: StoreState = load()
const listeners = new Set<() => void>()
let saveTimer: ReturnType<typeof setTimeout> | null = null

function persist() {
  if (typeof window === "undefined") return
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(state))
    } catch {
      // Quota or private mode: the demo keeps working in memory.
    }
  }, 250)
}

export function getState() {
  return state
}

export function setState(update: (s: StoreState) => StoreState) {
  state = update(state)
  persist()
  for (const l of listeners) l()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useStore<T>(selector: (s: StoreState) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => selector(state),
    () => selector(initial),
  )
}

export function resetStore() {
  state = { ...initial, startedAt: Date.now() }
  try {
    window.localStorage.removeItem(KEY)
  } catch {
    // ignore
  }
  for (const l of listeners) l()
}

// ── The demo clock ────────────────────────────────────────────────────────────
// History is fixed at Thursday, Sep 24, 09:12. Things done during the session are
// stamped with that morning plus the real minutes elapsed, so they read naturally
// next to the seeded data (“You approved … at 09:16”).

export function demoNow(): string {
  const started = state.startedAt || Date.now()
  const minutes = Math.floor((Date.now() - started) / 60_000)
  const total = minuteNumber(DEMO_NOW) - Math.floor(minuteNumber(DEMO_NOW) / 1440) * 1440 + minutes
  const hh = Math.min(23, Math.floor(total / 60))
  const mm = total % 60
  return `${DEMO_NOW.slice(0, 10)}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`
}

export function uid(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`
}

export function addAudit(event: Omit<AuditEvent, "id" | "at">) {
  setState((s) => ({
    ...s,
    audit: [{ ...event, id: uid("ev"), at: demoNow() }, ...s.audit].slice(0, 200),
  }))
}

// ── Conversations ─────────────────────────────────────────────────────────────

export function updateConversation(id: string, update: (c: Conversation) => Conversation) {
  setState((s) => ({
    ...s,
    conversations: s.conversations.map((c) => (c.id === id ? update(c) : c)),
  }))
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

export function deleteConversation(id: string) {
  setState((s) => ({ ...s, conversations: s.conversations.filter((c) => c.id !== id) }))
}
