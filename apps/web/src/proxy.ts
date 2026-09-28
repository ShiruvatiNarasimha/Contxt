// Route guard (Next 16’s middleware). An optimistic check on the prototype’s session
// cookies: signed-out visitors go to /signin, signed-in people without a workspace go
// to onboarding, and the auth pages send signed-in people straight to Ask in their workspace.
// Pages still check the session themselves; this only saves a render.
//
// Only page visits are redirected. Server Actions (and any other non-GET request) always
// pass: redirecting one makes the browser re-send the POST to a page that can’t answer it,
// which surfaces as “An unexpected response was received from the server.” That happens
// whenever the cookies change under an open page (onboarding finished in another tab,
// the Back button, a reset). The actions check the session themselves.
import { NextResponse, type NextRequest } from "next/server"

import {
  decode,
  landingPath,
  SESSION_COOKIE,
  WORKSPACE_COOKIE,
  type Session,
  type Workspace,
} from "@/lib/demo/session-shared"

export function proxy(request: NextRequest) {
  if (request.method !== "GET" && request.method !== "HEAD") return NextResponse.next()

  const { pathname, search } = request.nextUrl
  const session = decode<Session>(request.cookies.get(SESSION_COOKIE)?.value)
  const workspace = decode<Workspace>(request.cookies.get(WORKSPACE_COOKIE)?.value)
  const to = (path: string) => NextResponse.redirect(new URL(path, request.url))

  if (pathname === "/signin" || pathname === "/signup") {
    if (session && workspace) return to(landingPath(workspace.slug))
    if (session) return to("/onboarding")
    return NextResponse.next()
  }

  if (pathname.startsWith("/onboarding")) {
    if (!session) return to("/signup")
    if (workspace) return to(landingPath(workspace.slug))
    return NextResponse.next()
  }

  // Everything else this matcher sees is the product app: /<workspace>/…
  if (!session) return to(`/signin?next=${encodeURIComponent(pathname + search)}`)
  if (!workspace) return to("/onboarding")
  return NextResponse.next()
}

export const config = {
  matcher: [
    // Skip the landing page, API routes, Next internals and any file with an extension.
    "/((?!api|_next/static|_next/image|favicon.ico|icon|apple-icon|opengraph-image|robots.txt|sitemap.xml|.*\\..*).+)",
  ],
}
