// The prototype’s session, kept in three cookies so the server (and src/proxy.ts) can
// read it without a database: who is signed in, the workspace they created, and which
// tools they connected. In the real product these come from WorkOS and the API; the
// shapes are what the app code depends on, so swapping them out stays local.
// No `next/headers` here: this module also runs inside the proxy.
import type { ConnectorId } from "./providers"

export const SESSION_COOKIE = "luno_session"
export const WORKSPACE_COOKIE = "luno_workspace"
export const CONNECTIONS_COOKIE = "luno_connections"

export type AuthProvider = "google" | "microsoft" | "email"

export type Session = {
  name: string
  email: string
  provider: AuthProvider
  signedInAt: number
}

export type Workspace = {
  name: string
  slug: string
  region: "us" | "eu"
  size: string
  role: string
  uses: string[]
  createdAt: number
}

/** Connector id → when it was connected (epoch ms) and by whom. */
export type Connections = Partial<Record<ConnectorId, { at: number; by: string }>>

export function encode(value: unknown) {
  return encodeURIComponent(JSON.stringify(value))
}

export function decode<T>(raw: string | undefined): T | null {
  if (!raw) return null
  try {
    return JSON.parse(decodeURIComponent(raw)) as T
  } catch {
    return null
  }
}

/** Where the app opens for a workspace: Ask Luno. Home stays one click away in the sidebar. */
export function landingPath(slug: string) {
  return `/${slug}/ask`
}

export function slugify(name: string) {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32) || "workspace"
  )
}

export const COOKIE_OPTIONS = {
  path: "/",
  sameSite: "lax" as const,
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  maxAge: 60 * 60 * 24 * 30,
}
