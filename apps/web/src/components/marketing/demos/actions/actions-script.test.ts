import { describe, expect, it } from "vitest"

import {
  APPROVAL_GATE,
  gateFor,
  pipelineAt,
  proposalEnd,
  proposals,
  route,
  type Policy,
} from "./actions-script"

const policies: Policy[] = ["ask", "auto"]
const byId = (id: string) => proposals.find((p) => p.id === id)!

describe("action rules", () => {
  it.each(policies)("never lets a rule approve anything outside Halcyon (%s)", (policy) => {
    for (const p of proposals.filter((x) => x.external)) {
      expect(route(p, policy).verdict).not.toBe("automatic")
    }
  })

  it.each(policies)("never acts on an instruction found in content (%s)", (policy) => {
    for (const p of proposals.filter(
      (x) => x.origin === "content" || x.recipientFrom === "content",
    )) {
      expect(route(p, policy).verdict).toBe("blocked")
    }
  })

  it("asks a person about the customer email whatever the rule says", () => {
    expect(route(byId("email"), "ask").verdict).toBe("approve")
    expect(route(byId("email"), "auto").verdict).toBe("approve")
  })

  it("lets the workspace rule decide for internal notes", () => {
    expect(route(byId("deal"), "ask").verdict).toBe("approve")
    expect(route(byId("deal"), "auto").verdict).toBe("automatic")
  })

  it("explains both reasons the invoice request was stopped", () => {
    expect(route(byId("invoices"), "auto").reasons).toHaveLength(2)
  })
})

describe("pipeline", () => {
  it("waits for approval and runs nothing before it", () => {
    const r = route(byId("email"), "ask")
    expect(gateFor(r)).toBe(APPROVAL_GATE)
    const f = pipelineAt(r, APPROVAL_GATE)
    expect(f.steps.approve).toBe("waiting")
    expect(f.steps.execute).toBe("pending")
    expect(f.logged).toBe(false)
  })

  it("runs once and logs after approval", () => {
    const r = route(byId("email"), "ask")
    const f = pipelineAt(r, proposalEnd(r))
    expect(f.steps.approve).toBe("done")
    expect(f.steps.execute).toBe("done")
    expect(f.logged).toBe(true)
    expect(f.done).toBe(true)
  })

  it("skips approval when a rule allows it", () => {
    const r = route(byId("deal"), "auto")
    expect(gateFor(r)).toBe(proposalEnd(r))
    const f = pipelineAt(r, proposalEnd(r))
    expect(f.steps.approve).toBe("skipped")
    expect(f.steps.execute).toBe("done")
  })

  it("never reaches the executor for a blocked request", () => {
    const r = route(byId("invoices"), "ask")
    for (let t = 0; t <= proposalEnd(r); t += 50) {
      const f = pipelineAt(r, t)
      expect(f.steps.execute === "done" || f.steps.execute === "active").toBe(false)
    }
    const end = pipelineAt(r, proposalEnd(r))
    expect(end.steps.propose).toBe("stopped")
    expect(end.steps.execute).toBe("skipped")
    expect(end.logged).toBe(true)
  })
})
