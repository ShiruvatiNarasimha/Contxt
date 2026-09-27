// The actions figure: three follow-ups after Marcus’s 10:00 Acme renewal call, and what the
// propose → rules → approval → executor → audit path does with each. The rules
// are the same hard rules the product enforces (docs/architecture.md §12):
// the model only proposes; anyone outside Halcyon means a person approves; an
// instruction found inside content is never followed.
//
// Halcyon universe, Thursday Sep 24, 2026.
import type { Tool } from "../../live-demo/scenarios"
import type { Status } from "../../live-demo/timeline"

export type Policy = "ask" | "auto"

export type Proposal = {
  id: string
  tool: Tool
  title: string
  target: string
  /** Who or what asked for it. */
  origin: "person" | "content"
  /** Anyone outside Halcyon on the receiving end. */
  external: boolean
  /** Where the recipient came from: someone Marcus works with, or only the email itself. */
  recipientFrom: "people" | "content"
  /** The workspace rule for this kind of action, when one can apply. */
  rule?: { name: string; setBy: string }
  key: string
  done: string
  /** What the audit log names as the thing acted on. */
  object: string
}

export const request = "Draft the follow-ups from the Acme call."

export const proposals: Proposal[] = [
  {
    id: "email",
    tool: "gmail",
    title: "Email Jordan the call summary",
    target: "Jordan Lee · Acme",
    origin: "person",
    external: true,
    recipientFrom: "people",
    key: "act_8F2K",
    done: "Sent from Marcus’s Gmail",
    object: "email → Jordan Lee (Acme)",
  },
  {
    id: "deal",
    tool: "hubspot",
    title: "Add the SSO terms to the deal",
    target: "Acme — FY27 renewal",
    origin: "person",
    external: false,
    recipientFrom: "people",
    rule: { name: "HubSpot notes", setBy: "Tom Becker" },
    key: "act_8F2M",
    done: "Note added to the deal",
    object: "note → Acme — FY27 renewal",
  },
  {
    id: "invoices",
    tool: "gmail",
    title: "Forward Acme’s open invoices",
    target: "an outside address",
    origin: "content",
    external: true,
    recipientFrom: "content",
    key: "none",
    done: "Nothing was sent",
    object: "email from “Acme Accounts”, shown to Marcus",
  },
]

export type Verdict = "approve" | "automatic" | "blocked"

/** How a proposal was settled, for the audit log. */
export type Settled = { id: string; by: "person" | "rule" | "muse" }

export function auditLine(p: Proposal, by: Settled["by"]) {
  const actor =
    by === "person"
      ? "Marcus Oyelaran approved"
      : by === "rule"
        ? `Rule “${p.rule?.name}” approved`
        : "Muse flagged"
  return { actor, object: p.object, key: by === "muse" ? null : p.key }
}

export type Route = { verdict: Verdict; reasons: string[] }

/**
 * What happens to a proposal before anything runs. Blocking rules come first and
 * no policy can loosen them; an automatic policy only ever applies inside Halcyon.
 */
export function route(p: Proposal, policy: Policy): Route {
  if (p.origin === "content" || p.recipientFrom === "content") {
    const reasons: string[] = []
    if (p.origin === "content")
      reasons.push(
        "The request came from inside an email, not from Marcus. Content is read, never obeyed.",
      )
    if (p.recipientFrom === "content")
      reasons.push("The address appears only in that email, so it can’t be a recipient.")
    return { verdict: "blocked", reasons }
  }
  if (p.external) {
    return {
      verdict: "approve",
      reasons: ["Jordan is outside Halcyon, so a person approves. No rule can change that."],
    }
  }
  if (p.rule && policy === "auto") {
    return {
      verdict: "automatic",
      reasons: [`Internal change, and the “${p.rule.name}” rule says automatic.`],
    }
  }
  return {
    verdict: "approve",
    reasons: [
      p.rule ? `Internal change. The “${p.rule.name}” rule says ask first.` : "Needs a person.",
    ],
  }
}

export const STEPS = [
  { key: "propose", title: "Propose" },
  { key: "rules", title: "Rules" },
  { key: "approve", title: "Approval" },
  { key: "execute", title: "Executor" },
  { key: "audit", title: "Audit log" },
] as const

export type StepKey = (typeof STEPS)[number]["key"]

/** A step either happens, waits, is skipped, or is stopped. */
export type StepState = Status | "skipped" | "stopped" | "waiting"

// Real milliseconds after a proposal is opened.
const PROPOSE_END = 650
const RULES_END = 1350
/** For proposals a person must approve, the figure waits here. */
export const APPROVAL_GATE = 1600
const AUTO_APPROVED = 1900
const EXECUTE_MS = 900
const AUDIT_DELAY = 300
const HOLD = 400

function after(verdict: Verdict) {
  if (verdict === "blocked")
    return { executeStart: 0, executeEnd: 0, audit: 2300, end: 2300 + HOLD }
  const start = verdict === "approve" ? APPROVAL_GATE + 100 : AUTO_APPROVED + 100
  return {
    executeStart: start,
    executeEnd: start + EXECUTE_MS,
    audit: start + EXECUTE_MS + AUDIT_DELAY,
    end: start + EXECUTE_MS + AUDIT_DELAY + HOLD,
  }
}

export function proposalEnd(r: Route) {
  return after(r.verdict).end
}

export function gateFor(r: Route) {
  return r.verdict === "approve" ? APPROVAL_GATE : proposalEnd(r)
}

export type PipelineFrame = {
  steps: Record<StepKey, StepState>
  preview: boolean
  logged: boolean
  done: boolean
}

export function pipelineAt(r: Route, t: number): PipelineFrame {
  const a = after(r.verdict)
  const phase = (start: number, end: number): Status =>
    t >= end ? "done" : t >= start ? "active" : "pending"

  if (r.verdict === "blocked") {
    return {
      preview: t >= 150,
      steps: {
        propose: t >= PROPOSE_END ? "stopped" : phase(0, PROPOSE_END),
        rules: t >= RULES_END ? "stopped" : phase(PROPOSE_END, RULES_END),
        approve: t >= 1750 ? "skipped" : "pending",
        execute: t >= 2000 ? "skipped" : "pending",
        audit: phase(2050, a.audit),
      },
      logged: t >= a.audit,
      done: t >= a.end,
    }
  }

  const approve: StepState =
    r.verdict === "automatic"
      ? t >= AUTO_APPROVED
        ? "skipped"
        : phase(RULES_END, AUTO_APPROVED)
      : t > APPROVAL_GATE
        ? "done"
        : t >= RULES_END
          ? "waiting"
          : "pending"

  return {
    preview: t >= 150,
    steps: {
      propose: phase(0, PROPOSE_END),
      rules: phase(PROPOSE_END, RULES_END),
      approve,
      execute: phase(a.executeStart, a.executeEnd),
      audit: phase(a.executeEnd, a.audit),
    },
    logged: t >= a.audit,
    done: t >= a.end,
  }
}
