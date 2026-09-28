// Sealing for Luno’s cookies (iron-session: AES-256-CBC + SHA-256 HMAC, via Web Crypto).
// Deliberately free of `server-only` and `next/headers`: the proxy and unit tests
// import it too. Never import it from a Client Component.
import { sealData, unsealData } from "iron-session"

export const SESSION_COOKIE = "luno_session"
/** A non-sensitive hint: the workspace someone last opened, for “continue where I was”. */
export const LAST_WORKSPACE_COOKIE = "luno_last"
/** The state and PKCE verifier of a sign-in in progress (10 minutes). */
export const OAUTH_COOKIE = "luno_oauth"
/** One-off message for the sign-in page (e.g. why a sign-in failed). */
export const FLASH_COOKIE = "luno_flash"

export const SESSION_MAX_AGE = 60 * 60 * 24 * 90 // the API decides when a session really ends
export const OAUTH_MAX_AGE = 60 * 10

const DEV_SECRET = "luno-development-only-session-secret-change-me"

/**
 * The key that seals the cookies. Required in production; development falls back
 * to a fixed key so `pnpm dev` works out of the box.
 */
export function sessionSecret() {
  const secret = process.env.LUNO_SESSION_SECRET
  if (secret && secret.length >= 32) return secret
  if (process.env.NODE_ENV === "production") {
    throw new Error("Set LUNO_SESSION_SECRET to a random string of at least 32 characters.")
  }
  return DEV_SECRET
}

/** What the browser holds: the API’s session token, sealed. Nothing else about the person. */
export type WebSession = { v: 1; token: string; userId: string }

export type PendingSignIn = { v: 1; state: string; verifier: string; next: string | null }

export async function unsealSession(raw: string | undefined): Promise<WebSession | null> {
  if (!raw) return null
  const data = await unsealData<Partial<WebSession>>(raw, {
    password: sessionSecret(),
    ttl: SESSION_MAX_AGE,
  })
  return data.v === 1 && typeof data.token === "string" && typeof data.userId === "string"
    ? { v: 1, token: data.token, userId: data.userId }
    : null
}

export function sealSession(session: WebSession) {
  return sealData(session, { password: sessionSecret(), ttl: SESSION_MAX_AGE })
}

export async function unsealPending(raw: string | undefined): Promise<PendingSignIn | null> {
  if (!raw) return null
  const data = await unsealData<Partial<PendingSignIn>>(raw, {
    password: sessionSecret(),
    ttl: OAUTH_MAX_AGE,
  })
  return data.v === 1 && typeof data.state === "string" && typeof data.verifier === "string"
    ? { v: 1, state: data.state, verifier: data.verifier, next: data.next ?? null }
    : null
}

export function sealPending(pending: PendingSignIn) {
  return sealData(pending, { password: sessionSecret(), ttl: OAUTH_MAX_AGE })
}

export const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge,
})

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function isSlug(value: string | undefined | null): value is string {
  return !!value && value.length <= 48 && SLUG.test(value)
}

/** A same-site path to continue to after signing in — never another origin. */
export function safeNext(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 500) return null
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return null
  for (let i = 0; i < value.length; i++) if (value.charCodeAt(i) < 32) return null
  return value
}

/** Where the app opens for a workspace: Ask Luno. Home stays one click away in the sidebar. */
export function landingPath(slug: string) {
  return `/${slug}/ask`
}
