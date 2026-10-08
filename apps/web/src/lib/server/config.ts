import "server-only"

import { site } from "@/lib/site"

/** Where the Luno API lives. Server Actions and route handlers call it; browsers never do.
 * A blank value (as `.env.example` leaves it) means the local default. */
export function apiUrl() {
  return (process.env.MUSE_API_URL || "http://localhost:8000").replace(/\/+$/, "")
}

/** The page WorkOS redirects back to. Must equal <MUSE_WEB_URL>/auth/callback on the API. */
export function callbackUrl() {
  return `${site.url.replace(/\/+$/, "")}/auth/callback`
}
