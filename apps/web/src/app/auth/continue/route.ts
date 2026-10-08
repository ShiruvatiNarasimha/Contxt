// GET /auth/continue — for a signed-in person: open the workspace they last used,
// their first workspace, or onboarding if they don’t have one yet.
import { NextResponse, type NextRequest } from "next/server"

import { apiClient } from "@/lib/api/client"
import { landingFor } from "@/lib/auth/destination"
import { clearSession, readSession } from "@/lib/server/session"

export async function GET(request: NextRequest) {
  const to = (path: string) => NextResponse.redirect(new URL(path, request.url))
  const session = await readSession()
  if (!session) return to("/signin")
  const { data, response } = await apiClient({ token: session.token }).GET("/v1/me")
  if (response.status === 401) {
    await clearSession()
    return to("/signin")
  }
  if (!data) return to("/onboarding")
  return to(await landingFor(data))
}
