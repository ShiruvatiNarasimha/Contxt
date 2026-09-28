// The answer stream the Ask screen renders (the API’s POST /ask, proxied by /api/ask):
// meta, step, stage, sources, block, delta, followups, done, error. The stored view
// of an answer (GET /conversations/{id}) is the same data, applied.
import type { ActionView, VerifiedView } from "@/lib/demo/engine/types"
import type { AppId, ConnectorId } from "@/lib/demo/providers"

export type { ActionView, VerifiedView }

export type Run = { t: string } | { strong: string } | { cite: number }

export type BlockKind = "p" | "li"

export type Block = { kind: BlockKind; runs: Run[] }

export type SourceCard = {
  n: number
  id: string
  app: AppId
  title: string
  location: string
  /** Wall clock on the workspace’s clock: "2026-09-23T16:02". */
  date: string
  author: string
  quote: string
  url: string
  /** Who can open it, in words. */
  audience: string
  status?: string | null
}

export type StepView = { label: string; done: string; apps?: AppId[] | null; ms: number }

export type Tone = "muted" | "signal" | "ok"

export type InspectorLine =
  | { kind: "kv"; k: string; v: string }
  | { kind: "count"; items: { label: string; n: number }[]; result: string }
  | { kind: "score"; label: string; app: AppId; score: number; used: boolean }
  | { kind: "note"; text: string; tone?: Tone | null }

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
  id: string
  name: string
  initials: string
  tone: "sand" | "sage" | "rose" | "slate" | "wheat"
  company?: string | null
}

export type AccessCheck = { title: string; app: AppId; n?: number | null; open: boolean[] }

export type AccessView = {
  readers: ReaderView[]
  checks: AccessCheck[]
  /** Sources the asker could have used that not every reader can open (titles only). */
  excluded: { title: string; app: AppId; why: string }[]
}

export type AnswerMeta = {
  title: string
  /** "dm" or "channel:<id>". */
  audience: string
  audienceLabel: string
  asker: ReaderView
  readers: ReaderView[]
  preview: boolean
  conversationId: string
  answerId: string
}

export type AnswerDone = {
  abstained: boolean
  workedMs: number
  summary: string
  access: AccessView
  verified?: VerifiedView
  note?: string | null
  /** Tools the question usually draws on that aren’t connected. */
  missing?: ConnectorId[] | null
}

export type AnswerEvent =
  | ({ type: "meta" } & AnswerMeta)
  | { type: "step"; index: number; status: "active" | "done"; step: StepView }
  | { type: "stage"; index: number; status: "active" | "done"; stage: StageView }
  | { type: "sources"; sources: SourceCard[] }
  | { type: "block"; kind: BlockKind }
  | { type: "delta"; runs: Run[] }
  | { type: "action"; action: ActionView }
  | { type: "followups"; items: string[] }
  | ({ type: "done" } & AnswerDone)
  | { type: "error"; message: string }

/** Who an answer can be for, from GET /audiences. */
export type AudienceOption = {
  id: string
  kind: "dm" | "channel"
  surface: "web" | "slack" | "teams"
  label: string
  members: number
  external: number
}

/** Someone an admin can preview answers as. */
export type PreviewPerson = {
  id: string
  name: string
  title: string | null
  company: string | null
  initials: string
  tone: ReaderView["tone"]
}

export type AskChoices = { audiences: AudienceOption[]; people: PreviewPerson[] }
