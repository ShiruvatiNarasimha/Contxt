// GET /api/search?workspace=…&q=…&app=… → the API’s permission-filtered hybrid search,
// for the Search page and the command menu. The browser never calls the API itself:
// this runs server-side with the signed-in person’s session.
import { apiClient } from "@/lib/api/client"
import { isSlug } from "@/lib/server/seal"
import { readSession } from "@/lib/server/session"

function problem(status: number, title: string, detail?: string) {
  return Response.json(
    { type: "about:blank", title, status, detail },
    { status, headers: { "content-type": "application/problem+json" } },
  )
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const slug = url.searchParams.get("workspace")
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 300)
  if (!isSlug(slug)) return problem(400, "Bad Request", "Say which workspace to search.")
  if (!q) return Response.json({ took: 0, results: [], timeScope: null })
  const session = await readSession()
  if (!session) return problem(401, "Unauthorized", "Sign in to search.")

  const apps = url.searchParams.getAll("app").slice(0, 13)
  const { data, response } = await apiClient({ token: session.token }).GET(
    "/v1/workspaces/{slug}/search",
    { params: { path: { slug }, query: { q, app: apps.length ? apps : undefined, limit: 24 } } },
  )
  if (!data) return problem(response.status, response.statusText || "Error")
  return Response.json(
    {
      took: data.took_ms,
      timeScope: data.time_scope,
      results: data.results.map((r) => ({ ...r, entities: [] as string[] })),
    },
    { headers: { "cache-control": "no-store" } },
  )
}
