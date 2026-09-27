// POST /api/ask → text/event-stream. The browser never sees the index: the plan is
// built here, from the session’s identity and connected tools, and only what the
// readers may see is streamed back. Aborting the request stops the stream.
import { z } from "zod"

import { canPostTo } from "@/lib/demo/access"
import { buildPlan } from "@/lib/demo/engine/plan"
import { encodeEvent } from "@/lib/demo/engine/sse"
import { timeline } from "@/lib/demo/engine/stream"
import { previewPersonas, type PersonId } from "@/lib/demo/people"
import { connectedIds, peopleFor, readSession } from "@/lib/demo/session"

const Ask = z.object({
  question: z.string().trim().min(1).max(500),
  audience: z.enum(["dm", "launch-atlas", "deal-acme", "leadership", "pellam-teams"]),
  viewAs: z.string().nullable(),
  instant: z.boolean().optional(),
  verified: z
    .array(
      z.object({
        id: z.string().max(64),
        question: z.string().max(300),
        answer: z.string().max(2000),
        sources: z.array(z.string().max(80)).max(10),
        owner: z.string().max(20),
        verified: z.string().max(20),
        expires: z.string().max(20),
      }),
    )
    .max(20)
    .optional(),
})

function problem(status: number, detail: string) {
  return Response.json(
    { type: "about:blank", title: status === 401 ? "Unauthorized" : "Bad Request", status, detail },
    { status, headers: { "content-type": "application/problem+json" } },
  )
}

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) return resolve()
    const timer = setTimeout(resolve, ms)
    signal.addEventListener("abort", () => {
      clearTimeout(timer)
      resolve()
    })
  })
}

export async function POST(request: Request) {
  const { session, workspace, connections } = await readSession()
  if (!session || !workspace) return problem(401, "Sign in to ask Muse.")

  const parsed = Ask.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return problem(400, "That request doesn’t look right.")
  const body = parsed.data

  const viewAs =
    body.viewAs && previewPersonas.includes(body.viewAs as PersonId)
      ? (body.viewAs as PersonId)
      : null
  const asker: PersonId = viewAs ?? "tom"
  if (!canPostTo(body.audience, asker))
    return problem(400, "That person isn’t in the conversation.")

  const people = peopleFor(session)
  const plan = buildPlan({
    question: body.question,
    asker,
    viewer: "tom",
    audience: body.audience,
    connected: connectedIds(connections),
    people,
    workspaceName: workspace.name,
    sessionVerified: (body.verified ?? []).map((v) => ({ ...v, owner: v.owner as PersonId })),
  })
  const events = timeline(plan)
  const signal = request.signal
  const encoder = new TextEncoder()

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let last = 0
      for (const { at, event } of events) {
        if (!body.instant && at > last) {
          await sleep(at - last, signal)
          last = at
        }
        if (signal.aborted) break
        controller.enqueue(encoder.encode(encodeEvent(event)))
      }
      controller.close()
    },
  })

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      "x-accel-buffering": "no",
    },
  })
}
