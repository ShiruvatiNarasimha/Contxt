// GET /connect/:provider/callback — where a tool sends the admin back from its consent
// page. The code and state go to the API with the admin’s own session; the API checks
// the state (single use, theirs, minutes old), connects the tool and says where to go.
import { NextResponse, type NextRequest } from "next/server"
import { z } from "zod"

import { apiClient } from "@/lib/api/client"
import { isSlug } from "@/lib/server/seal"
import { readSession } from "@/lib/server/session"

const Provider = z
  .string()
  .regex(/^[a-z0-9-]+$/)
  .max(40)

export async function GET(request: NextRequest, ctx: RouteContext<"/connect/[provider]/callback">) {
  const to = (path: string) => NextResponse.redirect(new URL(path, request.url))
  const provider = Provider.safeParse((await ctx.params).provider)
  const query = request.nextUrl.searchParams
  const state = query.get("state")
  if (!provider.success || !state) return to("/auth/continue")

  const session = await readSession()
  if (!session) {
    // The state stays valid for a few minutes: sign in and come straight back.
    const here = `${request.nextUrl.pathname}${request.nextUrl.search}`
    return to(`/signin?next=${encodeURIComponent(here)}`)
  }

  const { data, response } = await apiClient({ token: session.token }).POST(
    "/v1/oauth/{provider}/callback",
    {
      params: { path: { provider: provider.data } },
      body: {
        state: state.slice(0, 200),
        code: query.get("code")?.slice(0, 1000) ?? null,
        error: query.get("error")?.slice(0, 200) ?? null,
      },
    },
  )
  if (response.status === 401) return to("/signin")
  // An expired or reused link: back to the workspace, nothing connected. The slug is
  // checked before it becomes part of an address, whatever the API said.
  if (!data || !isSlug(data.slug) || data.provider !== provider.data) return to("/auth/continue")

  const page = `/${data.slug}/connections/${data.provider}`
  return to(data.error ? `${page}?error=${encodeURIComponent(data.error)}` : `${page}?connected=1`)
}
