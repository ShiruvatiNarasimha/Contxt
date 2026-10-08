"use server"

// Sign-in and sign-out. The API does the real work (it holds the WorkOS keys and
// issues the session); these actions keep its token in a sealed, httpOnly cookie.
import { cookies, headers } from "next/headers"
import { redirect } from "next/navigation"
import { z } from "zod"

import { apiClient, problemDetail } from "@/lib/api/client"
import { callbackUrl } from "@/lib/server/config"
import {
  cookieOptions,
  OAUTH_COOKIE,
  OAUTH_MAX_AGE,
  safeNext,
  sealPending,
} from "@/lib/server/seal"
import { clearSession, readSession, writeSession } from "@/lib/server/session"

import { landingFor } from "./destination"
import { pkcePair, randomState } from "./pkce"

async function userAgent() {
  return (await headers()).get("user-agent")
}

const DevSignIn = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.email().max(254),
  next: z.string().max(500).optional(),
})

/** Dev mode: sign in as whoever you say you are. The API refuses this in production. */
export async function signInDev(
  input: z.input<typeof DevSignIn>,
): Promise<{ next: string } | { error: string }> {
  const parsed = DevSignIn.safeParse(input)
  if (!parsed.success) return { error: "Enter your name and a work email." }
  const api = apiClient({ userAgent: await userAgent() })
  const { data, error } = await api.POST("/v1/auth/dev", {
    body: { name: parsed.data.name, email: parsed.data.email.toLowerCase() },
  })
  if (!data) return { error: problemDetail(error, "Sign-in didn’t work. Try again.") }
  await writeSession({ v: 1, token: data.token, userId: data.user.id })
  const next = safeNext(parsed.data.next)
  if (next) return { next }
  const me = await apiClient({ token: data.token }).GET("/v1/me")
  return { next: me.data ? await landingFor(me.data) : "/onboarding" }
}

const StartSignIn = z.object({
  provider: z.enum(["google", "microsoft", "email", "sso"]),
  email: z.email().max(254).optional(),
  screen: z.enum(["sign-in", "sign-up"]),
  next: z.string().max(500).optional(),
})

/** WorkOS: remember a state and PKCE verifier for this browser, then send it to sign in. */
export async function startSignIn(
  input: z.input<typeof StartSignIn>,
): Promise<{ url: string } | { error: string }> {
  const parsed = StartSignIn.safeParse(input)
  if (!parsed.success) return { error: "Enter a valid work email." }
  const state = randomState()
  const { verifier, challenge } = pkcePair()
  const { data, error } = await apiClient().POST("/v1/auth/workos/authorize", {
    body: {
      provider: parsed.data.provider,
      redirect_uri: callbackUrl(),
      state,
      code_challenge: challenge,
      login_hint: parsed.data.email ?? null,
      screen_hint: parsed.data.screen,
    },
  })
  if (!data) return { error: problemDetail(error, "Sign-in isn’t available right now.") }
  const sealed = await sealPending({ v: 1, state, verifier, next: safeNext(parsed.data.next) })
  ;(await cookies()).set(OAUTH_COOKIE, sealed, cookieOptions(OAUTH_MAX_AGE))
  return { url: data.url }
}

export async function signOut() {
  const session = await readSession()
  if (session) {
    // Best effort: the cookie goes either way.
    await apiClient({ token: session.token })
      .POST("/v1/auth/logout")
      .catch(() => undefined)
  }
  await clearSession()
  redirect("/signin")
}
