// The live state of actions: the seeded proposals plus anything proposed during the
// session, with approvals, rejections and policy changes applied. Approving runs the
// “executor”: a short delay, one result, one audit entry, and the same key if retried.
import { toast } from "sonner"

import { DONE_TEXT, modeFor, proposals, route, type ActionStatus, type Proposal } from "./actions"
import type { ActionView } from "./engine/types"
import { addAudit, demoNow, getState, setState, useStore } from "./store"

export type LiveAction = Proposal & { session?: boolean }

export function useLiveActions(): LiveAction[] {
  const overrides = useStore((s) => s.actions)
  const session = useStore((s) => s.sessionActions)
  const seeded: LiveAction[] = proposals.map((p) => {
    const o = overrides[p.id]
    return o
      ? {
          ...p,
          status: o.status,
          decidedBy: o.by === "rule" ? "rule" : "tom",
          decidedAt: o.at,
          result: o.result ?? p.result,
        }
      : p
  })
  const extra: LiveAction[] = Object.values(session)
    .filter((a) => !proposals.some((p) => p.id === a.id))
    .map((a) => {
      const o = overrides[a.id]
      const base: LiveAction = {
        id: a.id,
        kind: a.kind,
        app: a.app,
        title: a.title,
        target: a.target,
        preview: a.preview,
        requestedBy: "tom",
        via: a.via,
        approver: "tom",
        external: a.external,
        origin: "person",
        recipientFrom: "people",
        created: a.created,
        status: "proposed",
        key: a.key,
        sources: a.sources,
        session: true,
      }
      return o
        ? {
            ...base,
            status: o.status,
            decidedBy: o.by === "rule" ? "rule" : "tom",
            decidedAt: o.at,
            result: o.result,
          }
        : base
    })
  return [...extra, ...seeded].sort((a, b) => b.created.localeCompare(a.created))
}

function setStatus(id: string, status: ActionStatus, by: "you" | "rule", result?: string) {
  setState((s) => ({
    ...s,
    actions: { ...s.actions, [id]: { status, at: demoNow(), by, result } },
  }))
}

function find(id: string): Pick<Proposal, "kind" | "title" | "target" | "key"> | undefined {
  const seeded = proposals.find((p) => p.id === id)
  if (seeded) return seeded
  return getState().sessionActions[id]
}

/** Approve and execute. Idempotent: approving twice runs once. */
export function approve(id: string, by: "you" | "rule" = "you") {
  const seededStatus = proposals.find((p) => p.id === id)?.status
  const current = getState().actions[id]?.status ?? seededStatus
  if (current && current !== "proposed" && current !== "approved") return
  const action = find(id)
  if (!action) return
  setStatus(id, "executing", by)
  addAudit({
    actor: by === "rule" ? "rule" : "tom",
    verb: "approved",
    object: `${action.title.charAt(0).toLowerCase()}${action.title.slice(1)}`,
    category: "action",
    detail: `key ${action.key}`,
  })
  window.setTimeout(() => {
    const result = `${DONE_TEXT[action.kind]} · ${action.target}`
    setStatus(id, "succeeded", by, result)
    addAudit({
      actor: "muse",
      verb: "executed",
      object: action.target,
      category: "action",
      detail: `key ${action.key} · ran once`,
    })
    toast.success(DONE_TEXT[action.kind], {
      description: `${action.target} · logged to the audit trail`,
    })
  }, 1300)
}

export function reject(id: string) {
  const action = find(id)
  if (!action) return
  setStatus(id, "rejected", "you")
  addAudit({
    actor: "tom",
    verb: "dismissed",
    object: action.title,
    category: "action",
    detail: "Nothing ran",
  })
}

/** Register an action proposed in an answer. Runs it at once if a rule allows. */
export function registerProposal(action: ActionView, via: string, sources: string[]) {
  const state = getState()
  const seeded = proposals.some((p) => p.id === action.id)
  if (!seeded && !state.sessionActions[action.id]) {
    setState((s) => ({
      ...s,
      sessionActions: {
        ...s.sessionActions,
        [action.id]: { ...action, created: demoNow(), via, sources },
      },
    }))
  }
  const verdict = route(
    { origin: "person", recipientFrom: "people", external: action.external, kind: action.kind },
    modeFor(action.kind, state.policies),
  ).verdict
  const status = getState().actions[action.id]?.status
  if (verdict === "automatic" && !status) approve(action.id, "rule")
}

export function effectiveVerdict(
  p: Pick<Proposal, "origin" | "recipientFrom" | "external" | "kind">,
  policies: ReturnType<typeof getState>["policies"],
) {
  return route(p, modeFor(p.kind, policies))
}
