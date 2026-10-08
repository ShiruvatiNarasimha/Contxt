// GET /api/workspaces/:slug/connections → the workspace's connections, for screens that
// poll sync progress outside the workspace layout (onboarding). Server-side with the
// signed-in person’s session; the browser never talks to the API itself.
import { apiClient } from "@/lib/api/client"
import { isSlug } from "@/lib/server/seal"
import { readSession } from "@/lib/server/session"

function problem(status: number, title: string) {
  return Response.json(
    { type: "about:blank", title, status },
    {
      status,
      headers: { "content-type": "application/problem+json", "cache-control": "no-store" },
    },
  )
}

export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/workspaces/[slug]/connections">,
) {
  const { slug } = await ctx.params
  if (!isSlug(slug)) return problem(404, "Not Found")
  const session = await readSession()
  if (!session) return problem(401, "Unauthorized")
  const { data, response } = await apiClient({ token: session.token }).GET(
    "/v1/workspaces/{slug}/connections",
    { params: { path: { slug } } },
  )
  if (!data) return problem(response.status, response.statusText || "Error")
  return Response.json(data, { headers: { "cache-control": "no-store" } })
}
