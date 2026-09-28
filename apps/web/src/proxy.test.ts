import { NextRequest } from "next/server"
import { describe, expect, it } from "vitest"

import { proxy } from "./proxy"

const enc = (v: unknown) => encodeURIComponent(JSON.stringify(v))
const session = `luno_session=${enc({ name: "Tom Becker", email: "tom@halcyon.io", provider: "google", signedInAt: 1 })}`
const workspace = `luno_workspace=${enc({ name: "Halcyon", slug: "halcyon", region: "us", size: "101–500", role: "COO", uses: [], createdAt: 1 })}`

function request(
  path: string,
  init: { method?: string; cookies?: string[]; action?: boolean } = {},
) {
  const headers = new Headers()
  if (init.cookies?.length) headers.set("cookie", init.cookies.join("; "))
  if (init.action) headers.set("next-action", "40df1a054398")
  return new NextRequest(new URL(path, "http://localhost:3000"), {
    method: init.method ?? "GET",
    headers,
  })
}

const isRedirect = (res: Response) => res.status >= 300 && res.status < 400

describe("proxy", () => {
  it("sends page visits to the right place", () => {
    // Signed-in people with a workspace land on Ask, not Home.
    const toWorkspace = proxy(request("/onboarding", { cookies: [session, workspace] }))
    expect(isRedirect(toWorkspace)).toBe(true)
    expect(toWorkspace.headers.get("location")).toBe("http://localhost:3000/halcyon/ask")

    const fromSignin = proxy(request("/signin", { cookies: [session, workspace] }))
    expect(fromSignin.headers.get("location")).toBe("http://localhost:3000/halcyon/ask")

    const toSignin = proxy(request("/halcyon/ask"))
    expect(toSignin.headers.get("location")).toBe(
      "http://localhost:3000/signin?next=%2Fhalcyon%2Fask",
    )
  })

  it("never redirects a server action, even when the cookies changed under the page", () => {
    // Onboarding finished in another tab, then Connect is clicked on the old page.
    expect(
      isRedirect(
        proxy(
          request("/onboarding", { method: "POST", cookies: [session, workspace], action: true }),
        ),
      ),
    ).toBe(false)
    // Signed out elsewhere, then an action runs on an app page.
    expect(
      isRedirect(proxy(request("/halcyon/connections", { method: "POST", action: true }))),
    ).toBe(false)
  })
})
