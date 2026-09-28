"use server"

// Mutations for the prototype session. In the real product these are calls to the API
// (WorkOS sign-in, POST /v1/workspaces, the OAuth callback for each connector); here they
// write cookies, so every screen that reads the session re-renders in the same round trip.
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { z } from "zod"

import { connectorById, type ConnectorId } from "./providers"
import {
  CONNECTIONS_COOKIE,
  COOKIE_OPTIONS,
  decode,
  encode,
  landingPath,
  SESSION_COOKIE,
  slugify,
  WORKSPACE_COOKIE,
  type Connections,
  type Session,
  type Workspace,
} from "./session-shared"

const SignIn = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.email().max(254),
  provider: z.enum(["google", "microsoft", "email"]),
})

export async function signIn(
  input: z.input<typeof SignIn>,
): Promise<{ next: string } | { error: string }> {
  const parsed = SignIn.safeParse(input)
  if (!parsed.success) return { error: "Enter your name and a work email." }
  const store = await cookies()
  const session: Session = {
    ...parsed.data,
    email: parsed.data.email.toLowerCase(),
    signedInAt: Date.now(),
  }
  store.set(SESSION_COOKIE, encode(session), COOKIE_OPTIONS)
  const workspace = decode<Workspace>(store.get(WORKSPACE_COOKIE)?.value)
  return { next: workspace ? landingPath(workspace.slug) : "/onboarding" }
}

export async function signOut() {
  const store = await cookies()
  store.delete(SESSION_COOKIE)
  redirect("/signin")
}

const CreateWorkspace = z.object({
  name: z.string().trim().min(2).max(60),
  region: z.enum(["us", "eu"]),
  size: z.string().max(20),
  role: z.string().trim().max(60),
  uses: z.array(z.string().max(60)).max(8),
})

export async function createWorkspace(
  input: z.input<typeof CreateWorkspace>,
): Promise<{ next: string } | { error: string }> {
  const parsed = CreateWorkspace.safeParse(input)
  if (!parsed.success) return { error: "Give your workspace a name." }
  const store = await cookies()
  // Signed out in another tab: go and sign in again rather than fail quietly.
  if (!decode<Session>(store.get(SESSION_COOKIE)?.value)) redirect("/signin")
  const workspace: Workspace = {
    ...parsed.data,
    slug: slugify(parsed.data.name),
    createdAt: Date.now(),
  }
  store.set(WORKSPACE_COOKIE, encode(workspace), COOKIE_OPTIONS)
  return { next: landingPath(workspace.slug) }
}

const Ids = z.array(z.string()).max(20)

function readConnections(raw: string | undefined) {
  return decode<Connections>(raw) ?? {}
}

/** Connect (or disconnect) tools. Returns the connected ids afterwards. */
export async function setConnections(input: { connect?: string[]; disconnect?: string[] }) {
  const connect = Ids.parse(input.connect ?? []).filter(
    (id): id is ConnectorId => id in connectorById,
  )
  const disconnect = Ids.parse(input.disconnect ?? []).filter(
    (id): id is ConnectorId => id in connectorById,
  )
  const store = await cookies()
  const session = decode<Session>(store.get(SESSION_COOKIE)?.value)
  if (!session) redirect("/signin")
  const next = readConnections(store.get(CONNECTIONS_COOKIE)?.value)
  const now = Date.now()
  for (const id of connect)
    if (!next[id] && !connectorById[id].comingSoon) next[id] = { at: now, by: session.name }
  for (const id of disconnect) delete next[id]
  store.set(CONNECTIONS_COOKIE, encode(next), COOKIE_OPTIONS)
  return { connected: Object.keys(next) as ConnectorId[] }
}

/** Start the prototype over: signs out and forgets the workspace and its connections. */
export async function resetDemo() {
  const store = await cookies()
  store.delete(SESSION_COOKIE)
  store.delete(WORKSPACE_COOKIE)
  store.delete(CONNECTIONS_COOKIE)
  redirect("/signup")
}
