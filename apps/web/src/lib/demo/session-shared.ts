// The prototype’s connections, kept in a cookie until the connections API replaces
// them. (Who is signed in and their workspace now come from the API.)
// No `next/headers` here: this module also runs inside the proxy.
import type { ConnectorId } from "./providers"

export const CONNECTIONS_COOKIE = "luno_connections"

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
