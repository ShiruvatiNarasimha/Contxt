// GET /api/search?q=…&app=… → permission-filtered search over the fake index, for the
// Search page and the command menu. Same filter as answers: the signed-in person’s
// access and the tools they’ve connected.
import { canOpen, describeAcl } from "@/lib/demo/access"
import { fillMe } from "@/lib/demo/corpus"
import { search } from "@/lib/demo/engine/retrieve"
import { appConnector, type AppId } from "@/lib/demo/providers"
import { connectedIds, peopleFor, readSession } from "@/lib/demo/session"

export async function GET(request: Request) {
  const { session, workspace, connections } = await readSession()
  if (!session || !workspace) {
    return Response.json(
      { type: "about:blank", title: "Unauthorized", status: 401 },
      { status: 401, headers: { "content-type": "application/problem+json" } },
    )
  }
  const url = new URL(request.url)
  const q = (url.searchParams.get("q") ?? "").slice(0, 200)
  const apps = url.searchParams.getAll("app") as AppId[]
  const connected = new Set(connectedIds(connections))
  const people = peopleFor(session)
  const started = performance.now()

  const { hits } = search(
    q,
    (doc) =>
      connected.has(appConnector[doc.app]) &&
      canOpen("tom", doc.acl) &&
      (apps.length === 0 || apps.includes(doc.app)),
    24,
  )

  return Response.json({
    took: Math.max(8, Math.round(performance.now() - started) + 11),
    results: hits.map((h) => ({
      id: h.doc.id,
      app: h.doc.app,
      kind: h.doc.kind,
      title: fillMe(h.doc.title, people.tom.name),
      location: fillMe(h.doc.location, people.tom.name),
      date: h.doc.date,
      author: people[h.doc.author]?.name ?? h.doc.author,
      text: fillMe(h.doc.text, people.tom.name),
      url: h.doc.url,
      status: h.doc.status ?? null,
      audience: describeAcl(h.doc.acl, workspace.name),
      score: Number(h.score.toFixed(3)),
      matched: h.matched,
      entities: h.doc.entities,
    })),
  })
}
