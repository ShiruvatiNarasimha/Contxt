import "server-only"

// Compatibility shim while screens move from the prototype to the API.
// Who is signed in (and their workspace) now come from the API; which tools are
// connected is still the prototype’s cookie until the connections API replaces it.
// Pages that have moved to the API use `@/lib/server/app` instead.
import { cookies } from "next/headers"
import { cache } from "react"

import { apiClient } from "@/lib/api/client"
import { LAST_WORKSPACE_COOKIE } from "@/lib/server/seal"
import { readSession as readWebSession } from "@/lib/server/session"

import { directoryFor } from "./people"
import type { ConnectorId } from "./providers"
import { CONNECTIONS_COOKIE, decode, type Connections } from "./session-shared"

export async function readConnections(): Promise<Connections> {
  return decode<Connections>((await cookies()).get(CONNECTIONS_COOKIE)?.value) ?? {}
}

export const readSession = cache(async () => {
  const connections = await readConnections()
  const web = await readWebSession()
  if (!web) return { session: null, workspace: null, connections }
  const { data } = await apiClient({ token: web.token }).GET("/v1/me")
  if (!data) return { session: null, workspace: null, connections }
  const last = (await cookies()).get(LAST_WORKSPACE_COOKIE)?.value
  const workspace = data.workspaces.find((w) => w.slug === last) ?? data.workspaces[0] ?? null
  return {
    session: { name: data.user.name, email: data.user.email },
    workspace: workspace ? { name: workspace.name, slug: workspace.slug } : null,
    connections,
  }
})

export function connectedIds(connections: Connections) {
  return Object.keys(connections) as ConnectorId[]
}

export function peopleFor(session: { name: string; email: string } | null) {
  return directoryFor(session ? { name: session.name, email: session.email } : null)
}
