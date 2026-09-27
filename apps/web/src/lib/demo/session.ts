// Server-side reads of the prototype session. Server Components, Server Actions and
// route handlers call these; nothing on the client can read the cookies directly.
import { cookies } from "next/headers"

import { directoryFor } from "./people"
import type { ConnectorId } from "./providers"
import {
  CONNECTIONS_COOKIE,
  decode,
  SESSION_COOKIE,
  WORKSPACE_COOKIE,
  type Connections,
  type Session,
  type Workspace,
} from "./session-shared"

export async function readSession() {
  const store = await cookies()
  const session = decode<Session>(store.get(SESSION_COOKIE)?.value)
  const workspace = decode<Workspace>(store.get(WORKSPACE_COOKIE)?.value)
  const connections = decode<Connections>(store.get(CONNECTIONS_COOKIE)?.value) ?? {}
  return { session, workspace, connections }
}

export function connectedIds(connections: Connections) {
  return Object.keys(connections) as ConnectorId[]
}

export function peopleFor(session: Session | null) {
  return directoryFor(session ? { name: session.name, email: session.email } : null)
}
