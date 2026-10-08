import "server-only"

import { cookies } from "next/headers"

import type { Schemas } from "@/lib/api/client"
import { landingPath, LAST_WORKSPACE_COOKIE } from "@/lib/server/seal"

/** Where someone lands after signing in: the workspace they last opened, else their
 * first one, else onboarding. */
export async function landingFor(me: Schemas["MeOut"]) {
  const last = (await cookies()).get(LAST_WORKSPACE_COOKIE)?.value
  const workspace = me.workspaces.find((w) => w.slug === last) ?? me.workspaces[0]
  return workspace ? landingPath(workspace.slug) : "/onboarding"
}
