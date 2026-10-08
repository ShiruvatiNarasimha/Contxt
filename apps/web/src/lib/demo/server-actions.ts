"use server"

// Prototype-only: until deleting a workspace is wired to the API, General settings
// “starts over” by signing out. Nothing on the server is deleted.
import { redirect } from "next/navigation"

import { apiClient } from "@/lib/api/client"
import { clearSession, readSession } from "@/lib/server/session"

export async function resetDemo() {
  const session = await readSession()
  if (session) {
    await apiClient({ token: session.token })
      .POST("/v1/auth/logout")
      .catch(() => undefined)
  }
  await clearSession()
  redirect("/signin")
}
