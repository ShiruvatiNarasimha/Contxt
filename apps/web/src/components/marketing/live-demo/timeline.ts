// The demo is a pure function of time: given a scenario and the milliseconds
// since it started, frameAt() says exactly what is on screen. The component
// only advances a clock. That keeps replay, reduced motion ("jump to the end")
// and testing trivial.
import type { Block, Scenario } from "./scenarios"

const TYPE_START = 700
const TYPE_MS_PER_CHAR = 26
const TYPE_MAX = 1800
const SEND_PAUSE = 320
const THINK_DELAY = 450
const ANSWER_DELAY = 350
const CHARS_PER_SECOND = 150
const ACTION_DELAY = 500

export type Status = "pending" | "active" | "done"

export type Schedule = {
  typeStart: number
  typeEnd: number
  sendAt: number
  thinkStart: number
  stepEnds: number[]
  thinkEnd: number
  answerStart: number
  answerEnd: number
  actionAt: number | null
  stageStarts: number[]
  stageEnds: number[]
  totalChars: number
  end: number
}

export type Frame = {
  /** Text in the composer (typing animation), empty once sent. */
  composer: string
  sent: boolean
  thinking: boolean
  steps: Status[]
  /** Steps collapse into one summary line once the answer starts. */
  stepsCollapsed: boolean
  answerChars: number
  streaming: boolean
  answerDone: boolean
  actionVisible: boolean
  stages: Status[]
  /** 0–1 progress per stage, for count-ups and score bars. */
  stageProgress: number[]
  done: boolean
}

export function runText(run: Block["runs"][number]): string {
  if (typeof run === "string") return run
  if ("strong" in run) return run.strong
  return ""
}

export function answerLength(blocks: Block[]): number {
  return blocks.reduce((sum, block) => sum + block.runs.map(runText).join("").length, 0)
}

export function schedule(s: Scenario): Schedule {
  const typeStart = TYPE_START
  const typeEnd = typeStart + Math.min(s.question.text.length * TYPE_MS_PER_CHAR, TYPE_MAX)
  const sendAt = typeEnd + SEND_PAUSE
  const thinkStart = sendAt + THINK_DELAY

  const stepEnds: number[] = []
  let cursor = thinkStart
  for (const step of s.steps) {
    cursor += step.ms
    stepEnds.push(cursor)
  }
  const thinkEnd = cursor
  const answerStart = thinkEnd + ANSWER_DELAY
  const totalChars = answerLength(s.answer)
  const answerEnd = answerStart + Math.round((totalChars / CHARS_PER_SECOND) * 1000)
  const actionAt = s.action ? answerEnd + ACTION_DELAY : null

  const stageEnds = s.stages.map((stage) => {
    if (stage.end === "answer") return answerEnd
    if (stage.end === "action") return actionAt ?? answerEnd
    return thinkStart + stage.end * (thinkEnd - thinkStart)
  })
  const stageStarts = stageEnds.map((_, i) => (i === 0 ? thinkStart : stageEnds[i - 1]))

  return {
    typeStart,
    typeEnd,
    sendAt,
    thinkStart,
    stepEnds,
    thinkEnd,
    answerStart,
    answerEnd,
    actionAt,
    stageStarts,
    stageEnds,
    totalChars,
    end: Math.max(actionAt ?? answerEnd, ...stageEnds),
  }
}

function status(t: number, start: number, end: number): Status {
  if (t >= end) return "done"
  if (t >= start) return "active"
  return "pending"
}

function clamp01(n: number) {
  return Math.min(1, Math.max(0, n))
}

export function frameAt(s: Scenario, sch: Schedule, t: number): Frame {
  const typedChars =
    t < sch.typeStart
      ? 0
      : Math.ceil(
          clamp01((t - sch.typeStart) / (sch.typeEnd - sch.typeStart)) * s.question.text.length,
        )

  return {
    composer: t < sch.sendAt ? s.question.text.slice(0, typedChars) : "",
    sent: t >= sch.sendAt,
    thinking: t >= sch.thinkStart,
    steps: sch.stepEnds.map((end, i) =>
      status(t, i === 0 ? sch.thinkStart : sch.stepEnds[i - 1], end),
    ),
    stepsCollapsed: t >= sch.answerStart,
    answerChars: Math.min(
      sch.totalChars,
      Math.max(0, Math.floor(((t - sch.answerStart) * CHARS_PER_SECOND) / 1000)),
    ),
    streaming: t >= sch.answerStart && t < sch.answerEnd,
    answerDone: t >= sch.answerEnd,
    actionVisible: sch.actionAt !== null && t >= sch.actionAt,
    stages: sch.stageEnds.map((end, i) => status(t, sch.stageStarts[i], end)),
    stageProgress: sch.stageEnds.map((end, i) => {
      const start = sch.stageStarts[i]
      return end === start ? (t >= end ? 1 : 0) : clamp01((t - start) / (end - start))
    }),
    done: t >= sch.end,
  }
}
