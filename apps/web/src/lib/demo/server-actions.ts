"use server"

// Prototype-only mutations that haven’t moved to the API yet. Connections live in a
// cookie until the connections API replaces them; everything about who is signed in
// and their workspace is real (see @/lib/auth/actions and @/lib/workspaces/actions).
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { z } from "zod"

import { apiClient } from "@/lib/api/client"
import { clearSession, readSession } from "@/lib/server/session"

import { readConnections } from "./session"
import { connectorById, type ConnectorId } from "./providers"
import { CONNECTIONS_COOKIE, COOKIE_OPTIONS, encode } from "./session-shared"

const Ids = z.array(z.string()).max(20)

/** Connect (or disconnect) tools. Returns the connected ids afterwards. */
export async function setConnections(input: { connect?: string[]; disconnect?: string[] }) {
  const connect = Ids.parse(input.connect ?? []).filter(
    (id): id is ConnectorId => id in connectorById,
  )
  const disconnect = Ids.parse(input.disconnect ?? []).filter(
    (id): id is ConnectorId => id in connectorById,
  )
  const session = await readSession()
  if (!session) redirect("/signin")
  const me = await apiClient({ token: session.token }).GET("/v1/me")
  const by = me.data?.user.name ?? "You"
  const next = await readConnections()
  const now = Date.now()
  for (const id of connect)
    if (!next[id] && !connectorById[id].comingSoon) next[id] = { at: now, by }
  for (const id of disconnect) delete next[id]
  ;(await cookies()).set(CONNECTIONS_COOKIE, encode(next), COOKIE_OPTIONS)
  return { connected: Object.keys(next) as ConnectorId[] }
}

/** Start the prototype over: forgets its connections and signs out. */
export async function resetDemo() {
  const session = await readSession()
  if (session) {
    await apiClient({ token: session.token })
      .POST("/v1/auth/logout")
      .catch(() => undefined)
  }
  ;(await cookies()).delete(CONNECTIONS_COOKIE)
  await clearSession()
  redirect("/signin")
}
