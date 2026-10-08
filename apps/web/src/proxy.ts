// Route guard (Next 16’s middleware). An optimistic check on the sealed session cookie:
// signed-out visitors go to /signin, signed-in people skip the auth pages. Pages still
// ask the API — this only saves a render. Workspace membership is never decided here.
//
// Only page visits are redirected. Server Actions (and any other non-GET request) always
// pass: redirecting one makes the browser re-send the POST to a page that can’t answer it,
// which surfaces as “An unexpected response was received from the server.”
import { NextResponse, type NextRequest } from "next/server"

import {
  cookieOptions,
  isSlug,
  LAST_WORKSPACE_COOKIE,
  SESSION_COOKIE,
  unsealSession,
} from "@/lib/server/seal"

export async function proxy(request: NextRequest) {
  if (request.method !== "GET" && request.method !== "HEAD") return NextResponse.next()

  const { pathname, search } = request.nextUrl
  const session = await unsealSession(request.cookies.get(SESSION_COOKIE)?.value)
  const to = (path: string) => NextResponse.redirect(new URL(path, request.url))

  if (pathname.startsWith("/auth/")) return NextResponse.next()

  if (pathname === "/signin" || pathname === "/signup") {
    // /auth/continue asks the API where this person belongs.
    return session ? to("/auth/continue") : NextResponse.next()
  }

  if (pathname.startsWith("/onboarding")) {
    return session ? NextResponse.next() : to("/signup")
  }

  // Everything else this matcher sees is the product app: /<workspace>/…
  if (!session) return to(`/signin?next=${encodeURIComponent(pathname + search)}`)

  const response = NextResponse.next()
  const slug = pathname.split("/")[1]
  if (isSlug(slug) && request.cookies.get(LAST_WORKSPACE_COOKIE)?.value !== slug) {
    response.cookies.set(LAST_WORKSPACE_COOKIE, slug, cookieOptions(60 * 60 * 24 * 365))
  }
  return response
}

export const config = {
  matcher: [
    // Skip the landing page, API routes, Next internals and any file with an extension.
    "/((?!api|_next/static|_next/image|favicon.ico|icon|apple-icon|opengraph-image|robots.txt|sitemap.xml|.*\\..*).+)",
  ],
}
