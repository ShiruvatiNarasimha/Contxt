// POST /api/ask → the API’s answer stream (text/event-stream), passed through as it
// arrives. The session token stays on the server; aborting the request (Esc, or
// leaving) aborts the upstream call, which stops the model.
import { z } from "zod"

import { apiUrl } from "@/lib/server/config"
import { readSession } from "@/lib/server/session"

const Ask = z.object({
  workspace: z
    .string()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .max(48),
  question: z.string().trim().min(1).max(500),
  conversationId: z.uuid().nullable().optional(),
  audience: z.string().regex(/^(dm|channel:[0-9a-f-]{36})$/),
  previewAs: z.uuid().nullable().optional(),
})

function problem(status: number, detail: string) {
  return Response.json(
    {
      type: "about:blank",
      title: status === 401 ? "Unauthorized" : "Bad Request",
      status,
      detail,
    },
    { status, headers: { "content-type": "application/problem+json" } },
  )
}

export async function POST(request: Request) {
  const session = await readSession()
  if (!session) return problem(401, "Sign in to ask Luno.")
  const parsed = Ask.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return problem(400, "That request doesn’t look right.")
  const body = parsed.data

  let upstream: Response
  try {
    upstream = await fetch(`${apiUrl()}/v1/workspaces/${body.workspace}/ask`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session.token}`,
        "content-type": "application/json",
        accept: "text/event-stream",
      },
      body: JSON.stringify({
        question: body.question,
        conversation_id: body.conversationId ?? null,
        audience: body.audience,
        preview_as: body.previewAs ?? null,
      }),
      signal: request.signal,
      cache: "no-store",
    })
  } catch {
    return problem(502, "Luno couldn’t be reached. Try again.")
  }
  if (!upstream.ok || !upstream.body) {
    const detail = (await upstream.json().catch(() => null)) as { detail?: string } | null
    return problem(upstream.status, detail?.detail ?? "Luno couldn’t answer just now.")
  }
  return new Response(upstream.body, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      "x-accel-buffering": "no",
    },
  })
}
