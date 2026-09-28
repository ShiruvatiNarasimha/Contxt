import { describe, expect, it } from "vitest"

import { answerLength } from "../../live-demo/timeline"
import {
  MAIL_END,
  SLACK_END,
  TERMINAL_GATE,
  mailAt,
  phone,
  phoneAt,
  phoneEnd,
  slack,
  slackAt,
  terminal,
  terminalAt,
  terminalEnd,
} from "./surfaces-script"

describe("slack", () => {
  it("types the question before sending it, then clears the composer", () => {
    expect(slackAt(0).typed).toBe(0)
    const beforeSend = [...Array(60).keys()].map((i) => slackAt(i * 50)).filter((f) => !f.sent)
    expect(Math.max(...beforeSend.map((f) => f.typed))).toBe(slack.question.length)
    expect(slackAt(SLACK_END).typed).toBe(0)
  })

  it("reads, then answers, then offers the action", () => {
    for (let t = 0; t <= SLACK_END; t += 25) {
      const f = slackAt(t)
      if (f.answerChars > 0) expect(f.working).toBe(false)
      if (f.actions) expect(f.sources).toBe(true)
    }
    const end = slackAt(SLACK_END)
    expect(end.answerChars).toBe(answerLength(slack.answer))
    expect(end.actions && end.done).toBe(true)
  })

  it("cites only sources it lists", () => {
    const cites = slack.answer.flatMap((b) =>
      b.runs.flatMap((r) => (typeof r === "object" && "cite" in r ? [r.cite] : [])),
    )
    for (const n of cites) expect(slack.sources[n - 1]).toBeDefined()
  })
})

describe("mail", () => {
  it("shows the reply after reading the thread, and the snackbar last", () => {
    const f = mailAt(MAIL_END)
    expect(f.sent && f.replied && f.chips && f.toast && f.done).toBe(true)
    expect(f.reading).toBe(false)
    for (let t = 0; t <= MAIL_END; t += 25) {
      const g = mailAt(t)
      expect(g.reading && g.replied).toBe(false)
      if (g.toast) expect(g.chips).toBe(true)
    }
  })
})

describe("phone", () => {
  it("answers the opener, then offers both quick replies", () => {
    const f = phoneAt(phoneEnd([]), [])
    expect(f.replied).toBe(true)
    expect(f.suggestions).toEqual(phone.followUps.map((x) => x.id))
  })

  it("answers a quick reply and stops offering it", () => {
    const at = phoneEnd([])
    const picks = [{ id: "sources" as const, at }]
    expect(phoneAt(at + 500, picks).suggestions).toEqual([])
    const f = phoneAt(phoneEnd(picks), picks)
    expect(f.followUps).toEqual([{ id: "sources", typing: false, replied: true }])
    expect(f.suggestions).toEqual(["maya"])
    expect(f.done).toBe(true)
  })
})

describe("terminal", () => {
  it("waits for the reader before touching Luno", () => {
    const f = terminalAt(TERMINAL_GATE, null)
    expect(f.asking).toBe(true)
    expect(f.calls.every((s) => s === "pending")).toBe(true)
    expect(f.answerChars).toBe(0)
    expect(f.done).toBe(false)
  })

  it("runs both tools and answers once allowed", () => {
    const f = terminalAt(terminalEnd("yes"), "yes")
    expect(f.asking).toBe(false)
    expect(f.calls).toEqual(["done", "done"])
    expect(f.answerChars).toBe(terminal.answer.join("").length)
    expect(f.sources && f.done).toBe(true)
    expect(f.declined).toBe(false)
  })

  it("never calls a tool it wasn’t allowed to", () => {
    for (let t = 0; t <= terminalEnd("yes"); t += 25) {
      const f = terminalAt(t, "no")
      expect(f.calls.every((s) => s === "pending")).toBe(true)
      expect(f.answerChars).toBe(0)
    }
    expect(terminalAt(terminalEnd("no"), "no").declined).toBe(true)
  })
})
