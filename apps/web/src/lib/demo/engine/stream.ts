// Paces an answer plan into the event sequence a real answer would produce: the
// thinking steps and inspector stages first, then the text in small chunks (roughly
// how tokens arrive from a model), then the proposed action, follow-ups and `done`.
import type { AnswerPlan } from "./plan"
import type { AnswerEvent, Run } from "./types"

export type Timed = { at: number; event: AnswerEvent }

const START = 250
const ANSWER_GAP = 320
const CHARS_PER_SECOND = 165
const STAGE_FRACTIONS = [0.14, 0.3, 0.62, 0.9]

/** Words grouped into chunks of about six characters; every space is kept, leading ones too. */
export function chunk(text: string) {
  const words = text.match(/\s*\S+|\s+$/g) ?? []
  const out: string[] = []
  let cur = ""
  for (const w of words) {
    if (cur && cur.length + w.length > 7) {
      out.push(cur)
      cur = ""
    }
    cur += w
  }
  if (cur) out.push(cur)
  return out
}

export function timeline(plan: AnswerPlan): Timed[] {
  const out: Timed[] = []
  out.push({
    at: 0,
    event: {
      type: "meta",
      title: plan.title,
      audience: plan.audience,
      audienceLabel: plan.audienceLabel,
      asker: plan.asker,
      readers: plan.readers,
      preview: plan.preview,
    },
  })

  let cursor = START
  plan.steps.forEach((step, index) => {
    out.push({ at: cursor, event: { type: "step", index, status: "active", step } })
    cursor += step.ms
    out.push({ at: cursor, event: { type: "step", index, status: "done", step } })
  })
  const thinkEnd = cursor
  const thinking = thinkEnd - START

  let prev = START
  STAGE_FRACTIONS.forEach((f, index) => {
    const end = Math.round(START + thinking * f)
    const stage = plan.stages[index]
    out.push({ at: prev, event: { type: "stage", index, status: "active", stage } })
    out.push({ at: end, event: { type: "stage", index, status: "done", stage } })
    prev = end
  })

  out.push({ at: thinkEnd, event: { type: "sources", sources: plan.sources } })
  out.push({
    at: prev,
    event: { type: "stage", index: 4, status: "active", stage: plan.stages[4] },
  })

  let t = thinkEnd + ANSWER_GAP
  for (const block of plan.blocks) {
    out.push({ at: t, event: { type: "block", kind: block.kind } })
    for (const run of block.runs) {
      if ("cite" in run) {
        out.push({ at: t, event: { type: "delta", runs: [run] } })
        continue
      }
      const text = "t" in run ? run.t : run.strong
      for (const piece of chunk(text)) {
        const r: Run = "t" in run ? { t: piece } : { strong: piece }
        out.push({ at: t, event: { type: "delta", runs: [r] } })
        t += Math.round((piece.length / CHARS_PER_SECOND) * 1000)
      }
    }
    t += 60
  }
  const answerEnd = t
  out.push({
    at: answerEnd,
    event: { type: "stage", index: 4, status: "done", stage: plan.stages[4] },
  })
  out.push({
    at: answerEnd,
    event: { type: "stage", index: 5, status: "active", stage: plan.stages[5] },
  })

  let tail = answerEnd + 80
  if (plan.action) {
    tail = answerEnd + 450
    out.push({ at: tail, event: { type: "action", action: plan.action } })
  }
  out.push({ at: tail, event: { type: "stage", index: 5, status: "done", stage: plan.stages[5] } })
  if (plan.followups.length) {
    out.push({ at: tail + 150, event: { type: "followups", items: plan.followups } })
  }
  out.push({
    at: tail + 200,
    event: {
      type: "done",
      abstained: plan.abstained,
      workedMs: thinking,
      summary: plan.summary,
      access: plan.access,
      verified: plan.verified,
      note: plan.note,
      missing: plan.missing,
    },
  })

  return out.sort((a, b) => a.at - b.at)
}
