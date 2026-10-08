// GET /auth/callback — WorkOS sends the browser back here with a one-time code.
// The code is only accepted with the state and PKCE verifier this browser stored when
// it left (sealed cookie), and it is exchanged by the API, which holds the keys.
import { timingSafeEqual } from "node:crypto"

import { cookies } from "next/headers"
import { NextResponse, type NextRequest } from "next/server"

import { apiClient, problemDetail } from "@/lib/api/client"
import { landingFor } from "@/lib/auth/destination"
import { cookieOptions, FLASH_COOKIE, OAUTH_COOKIE, unsealPending } from "@/lib/server/seal"
import { writeSession } from "@/lib/server/session"

function sameState(a: string, b: string) {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const code = params.get("code")
  const state = params.get("state")
  const store = await cookies()
  const pending = await unsealPending(store.get(OAUTH_COOKIE)?.value)
  store.delete(OAUTH_COOKIE)

  const fail = (message: string) => {
    store.set(FLASH_COOKIE, message, cookieOptions(60))
    return NextResponse.redirect(new URL("/signin", request.url))
  }

  if (params.get("error")) return fail("Sign-in was cancelled. Try again when you’re ready.")
  if (!code || !state || !pending || !sameState(state, pending.state)) {
    // Expired, replayed, or started in another browser.
    return fail("That sign-in link has expired. Start again.")
  }

  const api = apiClient({ userAgent: request.headers.get("user-agent") })
  const { data, error } = await api.POST("/v1/auth/workos/callback", {
    body: { code, code_verifier: pending.verifier },
  })
  if (!data) return fail(problemDetail(error, "Sign-in didn’t complete. Try again."))

  await writeSession({ v: 1, token: data.token, userId: data.user.id })
  let destination = pending.next
  if (!destination) {
    const me = await apiClient({ token: data.token }).GET("/v1/me")
    destination = me.data ? await landingFor(me.data) : "/onboarding"
  }
  return NextResponse.redirect(new URL(destination, request.url))
}
