// The contract between the answer engine and the Ask UI: the events a streamed
// answer is made of (docs/architecture.md §15: status, delta, citation, done, error).
// Shared by the route handler that streams them and the client that renders them.
import type { AudienceId } from "../access"
import type { ActionKind, Preview } from "../actions"
import type { PersonId } from "../people"
import type { AppId, ConnectorId } from "../providers"

export type Run = { t: string } | { strong: string } | { cite: number }

export type BlockKind = "p" | "li"

export type Block = { kind: BlockKind; runs: Run[] }

export type SourceCard = {
  n: number
  id: string
  app: AppId
  title: string
  location: string
  date: string
  author: string
  quote: string
  url: string
  /** Who can open it, in words. */
  audience: string
  status?: string
}

export type StepView = { label: string; done: string; apps?: AppId[]; ms: number }

export type Tone = "muted" | "signal" | "ok"

export type InspectorLine =
  | { kind: "kv"; k: string; v: string }
  | { kind: "count"; items: { label: string; n: number }[]; result: string }
  | { kind: "score"; label: string; app: AppId; score: number; used: boolean }
  | { kind: "note"; text: string; tone?: Tone }

export type StageKey = "understand" | "access" | "search" | "rank" | "write" | "act"

export const STAGE_TITLES: Record<StageKey, string> = {
  understand: "Understand",
  access: "Check access",
  search: "Search",
  rank: "Rank",
  write: "Write",
  act: "Propose",
}

export type StageView = { key: StageKey; ms: number; lines: InspectorLine[] }

export type ReaderView = {
  id: PersonId
  name: string
  initials: string
  tone: "sand" | "sage" | "rose" | "slate" | "wheat"
  company?: string
}

export type AccessCheck = {
  title: string
  app: AppId
  n?: number
  /** One entry per reader, in the order of `readers`. */
  open: boolean[]
}

export type AccessView = {
  readers: ReaderView[]
  checks: AccessCheck[]
  /** Only when an admin previews someone else: sources they could open but the reader can’t. */
  excluded: { title: string; app: AppId; why: string }[]
}

export type ActionView = {
  id: string
  kind: ActionKind
  app: AppId
  title: string
  target: string
  preview: Preview
  approve: string
  done: string
  external: boolean
  key: string
  reasons: string[]
  verdict: "approve" | "automatic" | "blocked"
}

export type VerifiedView = { owner: string; verified: string; expires: string; served: number }

export type AnswerEvent =
  | {
      type: "meta"
      title: string
      audience: AudienceId
      audienceLabel: string
      asker: ReaderView
      readers: ReaderView[]
      preview: boolean
    }
  | { type: "step"; index: number; status: "active" | "done"; step: StepView }
  | { type: "stage"; index: number; status: "active" | "done"; stage: StageView }
  | { type: "sources"; sources: SourceCard[] }
  | { type: "block"; kind: BlockKind }
  | { type: "delta"; runs: Run[] }
  | { type: "action"; action: ActionView }
  | { type: "followups"; items: string[] }
  | {
      type: "done"
      abstained: boolean
      workedMs: number
      summary: string
      access: AccessView
      verified?: VerifiedView
      note?: string
      /** Tools the question usually draws on that aren’t connected. */
      missing?: ConnectorId[]
    }
  | { type: "error"; message: string }

export type AskRequest = {
  question: string
  audience: AudienceId
  viewAs: PersonId | null
  /** Pace the stream like a real answer, or send everything at once (replaying history). */
  instant?: boolean
  /** Answers verified during this session, which the server doesn’t store. */
  verified?: {
    id: string
    question: string
    answer: string
    sources: string[]
    owner: PersonId
    verified: string
    expires: string
  }[]
}
