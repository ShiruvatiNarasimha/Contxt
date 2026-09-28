import { NextRequest } from "next/server"
import { describe, expect, it } from "vitest"

import { proxy } from "./proxy"
import {
  LAST_WORKSPACE_COOKIE,
  SESSION_COOKIE,
  sealSession,
  unsealSession,
} from "./lib/server/seal"

async function sessionCookie() {
  return `${SESSION_COOKIE}=${await sealSession({ v: 1, token: "luno_st_x", userId: "u1" })}`
}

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
  it("sends signed-out visitors to sign in, keeping where they were going", async () => {
    const res = await proxy(request("/halcyon/ask?q=atlas"))
    expect(res.headers.get("location")).toBe(
      "http://localhost:3000/signin?next=%2Fhalcyon%2Fask%3Fq%3Datlas",
    )
    const onboarding = await proxy(request("/onboarding"))
    expect(onboarding.headers.get("location")).toBe("http://localhost:3000/signup")
  })

  it("lets the API decide where signed-in people belong", async () => {
    const cookie = await sessionCookie()
    const fromSignin = await proxy(request("/signin", { cookies: [cookie] }))
    expect(fromSignin.headers.get("location")).toBe("http://localhost:3000/auth/continue")
    // Never decided from cookies alone: onboarding and app pages render and check the API.
    expect(isRedirect(await proxy(request("/onboarding", { cookies: [cookie] })))).toBe(false)
    expect(isRedirect(await proxy(request("/halcyon/ask", { cookies: [cookie] })))).toBe(false)
  })

  it("remembers the workspace someone opened", async () => {
    const res = await proxy(request("/halcyon/ask", { cookies: [await sessionCookie()] }))
    expect(res.cookies.get(LAST_WORKSPACE_COOKIE)?.value).toBe("halcyon")
  })

  it("treats a forged or tampered cookie as signed out", async () => {
    const forged = `${SESSION_COOKIE}=${encodeURIComponent(JSON.stringify({ token: "x" }))}`
    const res = await proxy(request("/halcyon/ask", { cookies: [forged] }))
    expect(res.headers.get("location")).toContain("/signin")
    const sealed = await sealSession({ v: 1, token: "luno_st_x", userId: "u1" })
    const tampered = sealed.slice(0, -4) + "AAAA"
    expect(await unsealSession(tampered)).toBeNull()
  })

  it("never redirects auth routes or server actions", async () => {
    expect(isRedirect(await proxy(request("/auth/callback?code=x&state=y")))).toBe(false)
    expect(
      isRedirect(await proxy(request("/halcyon/connections", { method: "POST", action: true }))),
    ).toBe(false)
  })
})
