import "server-only"

// Compatibility shim for screens still on the prototype’s Halcyon data (answers,
// knowledge, briefs…) while they move to the API. Who is signed in, their workspace
// and which tools are connected all come from the API; the prototype content shows
// only in sample workspaces, which are the Halcyon company.
// Pages that have moved to the API use `@/lib/server/app` instead.
import { cookies } from "next/headers"
import { cache } from "react"

import { apiClient } from "@/lib/api/client"
import { LAST_WORKSPACE_COOKIE } from "@/lib/server/seal"
import { readSession as readWebSession } from "@/lib/server/session"

import { directoryFor } from "./people"
import { isConnectorId, type ConnectorId } from "./providers"

type ShimSession = {
  session: { name: string; email: string } | null
  workspace: { name: string; slug: string; sampleData: boolean } | null
  /** Connected tools whose prototype content may show (sample workspaces only). */
  connected: ConnectorId[]
}

const SIGNED_OUT: ShimSession = { session: null, workspace: null, connected: [] }

/** The signed-in person, the workspace at `slug` (or the last one visited), and its tools. */
export const readSession = cache(async (slug?: string): Promise<ShimSession> => {
  const web = await readWebSession()
  if (!web) return SIGNED_OUT
  const api = apiClient({ token: web.token })
  const { data } = await api.GET("/v1/me")
  if (!data) return SIGNED_OUT
  const wanted = slug ?? (await cookies()).get(LAST_WORKSPACE_COOKIE)?.value
  const workspace = data.workspaces.find((w) => w.slug === wanted) ?? data.workspaces[0] ?? null
  let connected: ConnectorId[] = []
  if (workspace?.sample_data) {
    const { data: tools } = await api.GET("/v1/workspaces/{slug}/connections", {
      params: { path: { slug: workspace.slug } },
    })
    connected = (tools?.connections ?? []).map((c) => c.provider).filter(isConnectorId)
  }
  return {
    session: { name: data.user.name, email: data.user.email },
    workspace: workspace
      ? { name: workspace.name, slug: workspace.slug, sampleData: workspace.sample_data }
      : null,
    connected,
  }
})

export function peopleFor(session: { name: string; email: string } | null) {
  return directoryFor(session ? { name: session.name, email: session.email } : null)
}
