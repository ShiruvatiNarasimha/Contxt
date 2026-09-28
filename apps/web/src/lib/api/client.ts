import "server-only"

import createClient from "openapi-fetch"

import { apiUrl } from "@/lib/server/config"

import type { paths } from "./schema"

export type { Schemas } from "./types"

/**
 * A typed client for the Luno API, generated from its OpenAPI schema
 * (`make gen-api`). Server-only: the session token never reaches the browser.
 */
export function apiClient(options: { token?: string; userAgent?: string | null } = {}) {
  const headers: Record<string, string> = {}
  if (options.token) headers.Authorization = `Bearer ${options.token}`
  // The API records which browser a session belongs to; we call it server-side.
  if (options.userAgent) headers["x-client-user-agent"] = options.userAgent.slice(0, 300)
  return createClient<paths>({ baseUrl: apiUrl(), cache: "no-store", headers })
}

/** The problem+json `detail` of a failed call, or a fallback people can read. */
export function problemDetail(error: unknown, fallback: string) {
  if (error && typeof error === "object" && "detail" in error) {
    const detail = (error as { detail?: unknown }).detail
    if (typeof detail === "string" && detail) return detail
  }
  return fallback
}
