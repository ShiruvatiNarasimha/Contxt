// POST /api/share-check → can an answer’s sources be shown to everyone in a channel?
// Used before sharing an answer somewhere new: the audience rule applies to the new
// readers too, and only counts come back — never which source or who is blocked.
import { z } from "zod"

import { openToAll, readersFor } from "@/lib/demo/access"
import { docById } from "@/lib/demo/corpus"
import { readSession } from "@/lib/demo/session"

const Body = z.object({
  sources: z.array(z.string().max(80)).max(20),
  audience: z.enum(["dm", "launch-atlas", "deal-acme", "leadership", "pellam-teams"]),
})

export async function POST(request: Request) {
  const { session } = await readSession()
  if (!session) return Response.json({ title: "Unauthorized", status: 401 }, { status: 401 })
  const parsed = Body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return Response.json({ title: "Bad Request", status: 400 }, { status: 400 })
  const readers = readersFor(parsed.data.audience, "tom")
  const blocked = parsed.data.sources.filter(
    (id) => !docById[id] || !openToAll(readers, docById[id].acl),
  ).length
  return Response.json({ ok: blocked === 0, blocked, readers: readers.length })
}
