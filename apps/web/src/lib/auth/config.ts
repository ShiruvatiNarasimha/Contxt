import "server-only"

import { cookies } from "next/headers"
import { cache } from "react"

import type { AuthMode } from "@/components/auth/auth-panel"
import { apiClient } from "@/lib/api/client"
import { FLASH_COOKIE } from "@/lib/server/seal"

/** How this deployment signs people in, or null when the API can’t be reached. */
export const getAuthMode = cache(async (): Promise<AuthMode> => {
  try {
    const { data } = await apiClient().GET("/v1/auth/config", {
      signal: AbortSignal.timeout(4000),
    })
    return data?.mode ?? null
  } catch {
    return null
  }
})

/** A message left by the sign-in callback (e.g. why it failed). Shown once-ish: it expires in a minute. */
export async function readFlash() {
  const value = (await cookies()).get(FLASH_COOKIE)?.value
  return value ? value.slice(0, 200) : undefined
}
