import "server-only"

import { cookies } from "next/headers"

import {
  cookieOptions,
  LAST_WORKSPACE_COOKIE,
  sealSession,
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  unsealSession,
  type WebSession,
} from "./seal"

/** The signed-in session, from a Server Component, Server Action or route handler. */
export async function readSession() {
  return unsealSession((await cookies()).get(SESSION_COOKIE)?.value)
}

/** Only Server Actions and route handlers can write cookies. */
export async function writeSession(session: WebSession) {
  const store = await cookies()
  store.set(SESSION_COOKIE, await sealSession(session), cookieOptions(SESSION_MAX_AGE))
}

export async function clearSession() {
  const store = await cookies()
  store.delete(SESSION_COOKIE)
  store.delete(LAST_WORKSPACE_COOKIE)
}
