// GET /auth/signout — where pages send someone whose session the API no longer
// accepts. It only clears the cookie when the API confirms the session is gone, so a
// link to it can’t sign anyone out.
import { NextResponse, type NextRequest } from "next/server"

import { apiClient } from "@/lib/api/client"
import { safeNext } from "@/lib/server/seal"
import { clearSession, readSession } from "@/lib/server/session"

export async function GET(request: NextRequest) {
  const next = safeNext(request.nextUrl.searchParams.get("next"))
  const signin = new URL("/signin", request.url)
  if (next) signin.searchParams.set("next", next)

  const session = await readSession()
  if (session) {
    const { response } = await apiClient({ token: session.token }).GET("/v1/me")
    if (response.ok) return NextResponse.redirect(new URL(next ?? "/auth/continue", request.url))
  }
  await clearSession()
  return NextResponse.redirect(signin)
}
